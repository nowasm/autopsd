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

/** 解析单个字体文件（ttf/otf）。失败返回 null。TTC 集合暂不处理。 */
export function parseFontFile(path: string): FontFace | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const header = readAt(fd, 0, 12)
    const tag = header.readUInt32BE(0)
    if (tag === 0x74746366) return null // 'ttcf' 集合，跳过
    const numTables = header.readUInt16BE(4)
    const dir = readAt(fd, 12, numTables * 16)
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
    // 样式名推断优先（OS/2 weight 在个别字体里不标准）
    const style = names.get(17) || names.get(2) || ''
    const sw = styleToWeight(style)
    if (sw != null) weightClass = sw
    if (/italic|oblique/i.test(style)) italic = true
    return { family, psName, weightClass, italic }
  } catch {
    return null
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
      if (ext !== '.ttf' && ext !== '.otf') continue
      const full = join(dir, name)
      try {
        if (!statSync(full).isFile()) continue
      } catch {
        continue
      }
      const face = parseFontFile(full)
      if (face) {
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
      if (score < bestScore) {
        bestScore = score
        best = f
      }
    }
    return best
  }

  get size(): number {
    return this.map.size
  }
}
