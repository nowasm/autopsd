/**
 * autopsd CLI 入口。
 * (shebang 由 tsup banner 注入，源码不写以免和 banner 重复)
 *
 * 命令：
 *   autopsd rename <input.psd> [-o out.psd] [--provider ...] [--dry-run]
 *   autopsd spec   <input.psd> [-o spec.md]  [--provider ...]
 *   autopsd auto   <input.psd> [--out-psd ...] [--out-spec ...]
 */
import { Command } from 'commander'
import { initNodeCanvas } from './canvas-node'
import {
  runRename,
  runSpec,
  runAuto,
  runHtml2Psd,
  type CommonCliOptions,
  type Html2PsdCliOptions,
} from './commands'

// 必须在任何业务模块跑起来之前注册 Node 端的 canvas 工厂。
initNodeCanvas()

const VERSION = '1.1.0'

const program = new Command()
program
  .name('autopsd')
  .description(
    'AI 辅助的 PSD 图层重命名 / 合并 + UI 功能实装规范生成器。\n' +
      '把 PSD 设计稿丢进来，让 AI 整理图层结构、产出可喂给代码生成 AI 的实装文档。'
  )
  .version(VERSION)

function withCommonOptions(cmd: Command): Command {
  return cmd
    .option(
      '--provider <name>',
      'AI provider: openai | claude | claude-cli | gemini | glm | doubao | kimi | custom',
      'claude-cli'
    )
    .option(
      '--api-key <key>',
      'API key（环境变量 AUTOPSD_API_KEY 同效）',
      process.env.AUTOPSD_API_KEY ?? ''
    )
    .option('--api-endpoint <url>', 'API endpoint 覆盖（不传走 provider 的默认）')
    .option('--model <name>', '模型名（不传走 provider 的默认）')
    .option(
      '--cli-path <path>',
      'claude 可执行文件路径（仅 --provider claude-cli 用到）',
      'claude'
    )
    .option('-v, --verbose', '把进度信息打到 stderr', false)
}

withCommonOptions(
  program
    .command('rename <input>')
    .description('AI 分析图层 → 应用 rename / merge / group → 另存为新 PSD')
    .option(
      '-o, --output <path>',
      'PSD 输出路径（默认 <input>.cleaned.psd）'
    )
    .option('--dry-run', '只打印建议，不写文件', false)
    .option('--json', '把建议以 JSON 输出到 stdout', false)
).action(async (input: string, opts: CommonCliOptions & {
  output?: string
  dryRun?: boolean
  json?: boolean
}) => {
  await runRename(input, {
    provider: opts.provider,
    apiKey: opts.apiKey,
    apiEndpoint: opts.apiEndpoint,
    model: opts.model,
    cliPath: opts.cliPath,
    verbose: opts.verbose,
    output: opts.output,
    dryRun: opts.dryRun,
    json: opts.json,
  })
})

withCommonOptions(
  program
    .command('spec <input>')
    .description('生成「UI 功能实装提示词」Markdown（喂给代码生成 AI）')
    .option('-o, --output <path>', 'Markdown 输出路径（默认输出到 stdout）')
).action(async (input: string, opts: CommonCliOptions & { output?: string }) => {
  await runSpec(input, {
    provider: opts.provider,
    apiKey: opts.apiKey,
    apiEndpoint: opts.apiEndpoint,
    model: opts.model,
    cliPath: opts.cliPath,
    verbose: opts.verbose,
    output: opts.output,
  })
})

withCommonOptions(
  program
    .command('auto <input>')
    .description('一次完成两件事：AI 整理图层 + 生成实装规范')
    .option('--out-psd <path>', '输出 PSD 路径（默认 <input>.cleaned.psd）')
    .option('--out-spec <path>', '输出 Markdown 路径（默认 <input>.spec.md）')
).action(async (input: string, opts: CommonCliOptions & {
  outPsd?: string
  outSpec?: string
}) => {
  await runAuto(input, {
    provider: opts.provider,
    apiKey: opts.apiKey,
    apiEndpoint: opts.apiEndpoint,
    model: opts.model,
    cliPath: opts.cliPath,
    verbose: opts.verbose,
    outPsd: opts.outPsd,
    outSpec: opts.outSpec,
  })
})

program
  .command('html2psd <input>')
  .description('把 HTML 文件 / URL 转成分层 PSD（文字层可编辑 + 背景/图片像素层 + 容器分组）')
  .option('-o, --output <path>', 'PSD 输出路径（默认 <input>.psd / 由 URL 推导）')
  .option('--viewport <WxH>', '浏览器视口尺寸，如 1440x900', '1440x900')
  .option('--scale <n>', '导出缩放（2 = @2x）', '1')
  .option('--viewport-only', '只捕获首屏可见区域（默认捕获整页）', false)
  .option('--editable-text', '文字输出为可编辑文字层（默认文字栅格化、保真度更高）', false)
  .option(
    '--fonts <dir>',
    '额外字体目录（可重复）；仅 --editable-text 的文字预览用，系统字体已自动注册',
    (val: string, acc: string[]) => {
      acc.push(val)
      return acc
    },
    [] as string[]
  )
  .option('--wait <ms|selector>', '加载后额外等待：毫秒数 或 等待某 CSS selector 出现')
  .option('-v, --verbose', '把进度信息打到 stderr', false)
  .action(async (input: string, opts: Html2PsdCliOptions) => {
    await runHtml2Psd(input, opts)
  })

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
