/**
 * 轻量 sfnt（ttf/otf）字体面解析 + 索引。
 *
 * napi-canvas 只按「家族名」注册，渲染时无法区分同家族的不同字重；而 PSD 文字层
 * 想让 Photoshop 选到正确字重，需要给出该字重那一款的确切字体名（PostScript 名）。
 * 本模块从字体文件的 name / OS/2 表里读出 family / PostScript 名 / 字重等级，建立
 *   (family 小写) -> [ {weightClass, italic, psName} ... ]
 * 的索引，供 resolveFace(family, weight, italic) 选出最接近的那一款。
 *
 * 为了快，只对每个文件做局部读取（sfnt 头 + 表目录 + name/OS2 两张表的字节段），
 * 不整文件读入 —— 否则像 NotoSansSC 这种 8MB+ 的 OTF 全读会很慢。
 */
import { openSync, readSync, closeSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

export interface FontFace {
  family: string
  psName: string
  weightClass: number
  italic: boolean
  /** 字体文件路径，用于按需解析 cmap 做字形覆盖查询 */
  path: string
  /** 该字体在文件里的表目录偏移（普通字体为 0；TTC 集合里每个子字体不同） */
  dirOffset: number
}

function readAt(fd: number, offset: number, length: number): Buffer {
  const buf = Buffer.alloc(length)
  readSync(fd, buf, 0, length, offset)
  return buf
}

function decodeUtf16BE(buf: Buffer): string {
  let s = ''
  for (let i = 0; i + 1 < buf.length; i += 2) {
    s += String.fromCharCode((buf[i] << 8) | buf[i + 1])
  }
  return s
}

/** 解析 name 表里指定 nameID 的字符串（优先 Windows/Unicode 平台 UTF-16BE，其次 Mac）。 */
function parseNameTable(buf: Buffer, wanted: number[]): Map<number, string> {
  const out = new Map<number, string>()
  if (buf.length < 6) return out
  const count = buf.readUInt16BE(2)
  const storageOffset = buf.readUInt16BE(4)
  const best = new Map<number, { score: number; value: string }>()
  for (let i = 0; i < count; i++) {
    const rec = 6 + i * 12
    if (rec + 12 > buf.length) break
    const platformID = buf.readUInt16BE(rec)
    const nameID = buf.readUInt16BE(rec + 6)
    if (!wanted.includes(nameID)) continue
    const len = buf.readUInt16BE(rec + 8)
    const off = buf.readUInt16BE(rec + 10)
    const start = storageOffset + off
    if (start + len > buf.length) continue
    let value: string
    let score: number
    if (platformID === 3 || platformID === 0) {
      value = decodeUtf16BE(buf.slice(start, start + len))
      score = 2
    } else {
      value = buf.slice(start, start + len).toString('latin1')
      score = 1
    }
    value = value.trim()
    if (!value) continue
    const prev = best.get(nameID)
    if (!prev || score > prev.score) best.set(nameID, { score, value })
  }
  for (const [id, v] of best) out.set(id, v.value)
  return out
}

/**
 * 从样式名推字重 —— 比 OS/2 usWeightClass 可靠（有些字体如 JetBrains Mono 的
 * usWeightClass 是非标准插值值：SemiBold=472、Bold=558）。识别不出返回 null。
 */
function styleToWeight(style: string): number | null {
  const s = style.toLowerCase().replace(/[\s-]/g, '')
  if (/thin|hairline/.test(s)) return 100
  if (/extralight|ultralight/.test(s)) return 200
  if (/demilight|semilight/.test(s)) return 350
  if (/light/.test(s)) return 300
  if (/medium/.test(s)) return 500
  if (/semibold|demibold/.test(s)) return 600
  if (/extrabold|ultrabold/.test(s)) return 800
  if (/black|heavy/.test(s)) return 900
  if (/bold/.test(s)) return 700
  if (/regular|normal|book/.test(s)) return 400
  return null
}

// ----- cmap 字形覆盖：按需解析某个字体的 cmap，查询某码点是否有字形 -----

interface CmapRanges {
  // 升序、不重叠的 [start, end] 段（覆盖即有字形）
  starts: number[]
  ends: number[]
}

const coverageCache = new Map<string, CmapRanges | null>()

/** 在给定字体表目录里找某张表的 [offset, length] */
function findTable(dir: Buffer, numTables: number, tag: string): [number, number] | null {
  for (let i = 0; i < numTables; i++) {
    const rec = i * 16
    if (dir.slice(rec, rec + 4).toString('latin1') === tag) {
      return [dir.readUInt32BE(rec + 8), dir.readUInt32BE(rec + 12)]
    }
  }
  return null
}

/** 解析 cmap（格式 4 BMP / 格式 12 全 Unicode），返回覆盖段。失败返回 null。 */
function parseCmap(path: string, dirOffset: number): CmapRanges | null {
  const cacheKey = `${path}:${dirOffset}`
  if (coverageCache.has(cacheKey)) return coverageCache.get(cacheKey) ?? null
  let result: CmapRanges | null = null
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const header = readAt(fd, dirOffset, 12)
    const numTables = header.readUInt16BE(4)
    const dir = readAt(fd, dirOffset + 12, numTables * 16)
    const cmap = findTable(dir, numTables, 'cmap')
    if (!cmap) {
      coverageCache.set(cacheKey, null)
      return null
    }
    const [cmapOff, cmapLen] = cmap
    const tbl = readAt(fd, cmapOff, cmapLen)
    const nSub = tbl.readUInt16BE(2)
    // 选最合适的 Unicode 子表：优先 (3,10)/(3,1)/(0,*)
    let bestOff = -1
    let bestScore = -1
    for (let i = 0; i < nSub; i++) {
      const rec = 4 + i * 8
      const plat = tbl.readUInt16BE(rec)
      const enc = tbl.readUInt16BE(rec + 2)
      const off = tbl.readUInt32BE(rec + 4)
      let score = -1
      if (plat === 3 && enc === 10) score = 4
      else if (plat === 3 && enc === 1) score = 3
      else if (plat === 0) score = 2
      else if (plat === 3 && enc === 0) score = 1
      if (score > bestScore) {
        bestScore = score
        bestOff = off
      }
    }
    if (bestOff < 0) {
      coverageCache.set(cacheKey, null)
      return null
    }
    const format = tbl.readUInt16BE(bestOff)
    const starts: number[] = []
    const ends: number[] = []
    if (format === 4) {
      const segX2 = tbl.readUInt16BE(bestOff + 6)
      const segCount = segX2 / 2
      const endBase = bestOff + 14
      const startBase = endBase + segX2 + 2
      for (let s = 0; s < segCount; s++) {
        const end = tbl.readUInt16BE(endBase + s * 2)
        const start = tbl.readUInt16BE(startBase + s * 2)
        if (start > end || start === 0xffff) continue
        starts.push(start)
        ends.push(end)
      }
    } else if (format === 12) {
      const nGroups = tbl.readUInt32BE(bestOff + 12)
      let g = bestOff + 16
      for (let i = 0; i < nGroups; i++, g += 12) {
        const start = tbl.readUInt32BE(g)
        const end = tbl.readUInt32BE(g + 4)
        starts.push(start)
        ends.push(end)
      }
    } else {
      coverageCache.set(cacheKey, null)
      return null
    }
    result = { starts, ends }
  } catch {
    result = null
  } finally {
    if (fd !== null) closeSync(fd)
  }
  coverageCache.set(cacheKey, result)
  return result
}

/** 某字体面是否覆盖某码点（有可渲染字形） */
export function fontCovers(path: string, dirOffset: number, codepoint: number): boolean {
  const r = parseCmap(path, dirOffset)
  if (!r) return false
  for (let i = 0; i < r.starts.length; i++) {
    if (codepoint >= r.starts[i] && codepoint <= r.ends[i]) return true
  }
  return false
}

/** 解析文件里偏移 dirOffset 处的单个字体（普通字体 dirOffset=0；TTC 子字体各异）。 */
function parseFontAt(fd: number, path: string, dirOffset: number): FontFace | null {
  const header = readAt(fd, dirOffset, 12)
  const numTables = header.readUInt16BE(4)
  const dir = readAt(fd, dirOffset + 12, numTables * 16)
  let nameOff = 0
  let nameLen = 0
  let os2Off = 0
  let os2Len = 0
  let headOff = 0
  let headLen = 0
  for (let i = 0; i < numTables; i++) {
    const rec = i * 16
    const t = dir.slice(rec, rec + 4).toString('latin1')
    const off = dir.readUInt32BE(rec + 8)
    const len = dir.readUInt32BE(rec + 12)
    if (t === 'name') {
      nameOff = off
      nameLen = len
    } else if (t === 'OS/2') {
      os2Off = off
      os2Len = len
    } else if (t === 'head') {
      headOff = off
      headLen = len
    }
  }
  if (!nameOff) return null
  const names = parseNameTable(readAt(fd, nameOff, nameLen), [1, 2, 4, 6, 16, 17])
  const family = names.get(16) || names.get(1) || ''
  const psName = names.get(6) || names.get(4) || family
  if (!family || !psName) return null

  let weightClass = 400
  let italic = false
  if (os2Off && os2Len >= 64) {
    const os2 = readAt(fd, os2Off, 64)
    weightClass = os2.readUInt16BE(4)
    const fsSelection = os2.readUInt16BE(62)
    italic = (fsSelection & 0x01) !== 0
  } else if (headOff && headLen >= 46) {
    const head = readAt(fd, headOff, 46)
    const macStyle = head.readUInt16BE(44)
    italic = (macStyle & 0x02) !== 0
    if (macStyle & 0x01) weightClass = 700
  }
  const style = names.get(17) || names.get(2) || ''
  const sw = styleToWeight(style)
  if (sw != null) weightClass = sw
  if (/italic|oblique/i.test(style)) italic = true
  return { family, psName, weightClass, italic, path, dirOffset }
}

/**
 * 解析单个字体文件，返回其中所有字体面。
 *  - 普通 ttf/otf：1 个面。
 *  - TTC 集合（.ttc，如 Windows 的微软雅黑 msyh.ttc / 宋体 simsun.ttc）：每个子字体一个面。
 */
export function parseFontFile(path: string): FontFace[] {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const tag = readAt(fd, 0, 4).readUInt32BE(0)
    if (tag === 0x74746366) {
      // 'ttcf' 集合：u32 version, u32 numFonts, u32 offsets[]
      const head = readAt(fd, 0, 12)
      const numFonts = head.readUInt32BE(8)
      const offsets = readAt(fd, 12, numFonts * 4)
      const out: FontFace[] = []
      for (let i = 0; i < numFonts; i++) {
        const face = parseFontAt(fd, path, offsets.readUInt32BE(i * 4))
        if (face) out.push(face)
      }
      return out
    }
    const face = parseFontAt(fd, path, 0)
    return face ? [face] : []
  } catch {
    return []
  } finally {
    if (fd !== null) closeSync(fd)
  }
}

export class FontIndex {
  /** family(小写) -> faces */
  private map = new Map<string, FontFace[]>()

  add(face: FontFace): void {
    const key = face.family.toLowerCase()
    const arr = this.map.get(key) ?? []
    if (!arr.some((f) => f.psName === face.psName)) arr.push(face)
    this.map.set(key, arr)
  }

  /** 扫描目录里的字体文件并加入索引。 */
  addDir(dir: string): number {
    if (!existsSync(dir)) return 0
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      return 0
    }
    let n = 0
    for (const name of entries) {
      const ext = extname(name).toLowerCase()
      if (ext !== '.ttf' && ext !== '.otf' && ext !== '.ttc') continue
      const full = join(dir, name)
      try {
        if (!statSync(full).isFile()) continue
      } catch {
        continue
      }
      for (const face of parseFontFile(full)) {
        this.add(face)
        n++
      }
    }
    return n
  }

  /**
   * 给定 CSS 家族名 + 期望字重 + 是否斜体，挑出最接近的那一款字体面。
   * 找不到该家族返回 null（调用方退回「家族名 + fauxBold」老逻辑）。
   */
  resolve(family: string, weight: number, italic: boolean): FontFace | null {
    const faces = this.map.get(family.toLowerCase())
    if (!faces || faces.length === 0) return null
    let best: FontFace | null = null
    let bestScore = Infinity
    for (const f of faces) {
      const score = Math.abs(f.weightClass - weight) + (f.italic === italic ? 0 : 1000)
      // 同分（如 600 介于 Medium500/Bold700 正中、而无 SemiBold）时取较轻的一款 ——
      // 偏粗会让字显得发胖、间距外扩，视觉上比偏细更扎眼。
      if (score < bestScore || (score === bestScore && best && f.weightClass < best.weightClass)) {
        bestScore = score
        best = f
      }
    }
    return best
  }

  /**
   * 把一段文字按「哪个字体能渲染该字符」切成多个 run（用于 PSD styleRuns），实现
   * 浏览器式的逐字形回退：覆盖不到主字体的字符（如 ▸ 不在 Noto Sans SC 里）会落到
   * 回退链 / 符号字体里能渲染它的那一款。
   *
   * @param families  CSS font-family 回退链
   * @param fallbacks 额外兜底家族（系统符号字体等）
   * @returns runs：每段含 length（UTF-16 码元数）+ 字体面；只有 1 段时表示整段同字体
   */
  resolveRuns(
    families: string[],
    fallbacks: string[],
    weight: number,
    italic: boolean,
    text: string
  ): Array<{ length: number; face: FontFace }> {
    // 候选字体面（按家族链 + 兜底家族顺序，各取该字重一款），去重
    const candidates: FontFace[] = []
    const seen = new Set<string>()
    for (const fam of [...families, ...fallbacks]) {
      const face = this.resolve(fam, weight, italic)
      if (face && !seen.has(face.psName)) {
        seen.add(face.psName)
        candidates.push(face)
      }
    }
    if (candidates.length === 0) return []

    const pickFor = (cp: number): FontFace => {
      for (const f of candidates) {
        if (fontCovers(f.path, f.dirOffset, cp)) return f
      }
      return candidates[0] // 都不覆盖：退回首选（会是方块，已尽力）
    }

    const runs: Array<{ length: number; face: FontFace }> = []
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0
      const units = ch.length // UTF-16 码元数（代理对为 2）
      const face = pickFor(cp)
      const last = runs[runs.length - 1]
      if (last && last.face.psName === face.psName) last.length += units
      else runs.push({ length: units, face })
    }
    return runs
  }

  get size(): number {
    return this.map.size
  }
}
