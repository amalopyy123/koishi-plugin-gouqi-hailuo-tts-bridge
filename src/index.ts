import { Context, Schema, h } from 'koishi'

export const name = 'gouqi-hailuo-tts-bridge'

// --- 配置定义 ---
export interface Config {
  endpoint: string
  apiKey: string
  voices: {
    name: string
    aliases: string[]
  }[]
}

export const Config: Schema<Config> = Schema.object({
  endpoint: Schema.string()
    .description('Python 后端 TTS 接口地址')
    .default('http://localhost:9000/v1/audio/speech'),
  apiKey: Schema.string()
    .description('API Key (Bearer Token)')
    .role('secret'), // 设为 secret 不会在配置列表默认显示
  voices: Schema.array(Schema.object({
    name: Schema.string().description('模型名称 (对应海螺音色名)').required(),
    aliases: Schema.array(Schema.string()).description('指令别名'),
  })).description('注册的音色列表').default([
    { name: '专业女主持', aliases: ['女主持'] },
    { name: '抒情男声', aliases: ['男声'] },
    { name: '电台男主播', aliases: ['电台'] },
    { name: '阅历姐姐', aliases: ['姐姐'] },
    { name: '嚣张小姐', aliases: ['嚣张'] },
    { name: '傲娇御姐', aliases: ['御姐'] },
    { name: '甜美女声', aliases: ['甜美'] },
  ]),
})

export function apply(ctx: Context, config: Config) {
  // --- 核心网络请求函数 ---
  async function getSpeech(text: string, voice: string) {
    try {
      if (!config.apiKey) return '错误：请在配置中填写 API Key'
      
      const response = await ctx.http.post(config.endpoint, {
        input: text,
        voice: voice,
        model: 'tts-1'
      }, {
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        responseType: 'arraybuffer' // 必须以二进制接收数据
      })

      // 使用 Koishi 的 h.audio 发送音频流
      return h.audio(response, 'audio/mpeg')
    } catch (e) {
      if (e.response?.data) {
        // 尝试解析后端传回的 JSON 错误信息
        try {
          const decoder = new TextDecoder()
          const errorMsg = JSON.parse(decoder.decode(e.response.data))
          return `生成失败：${errorMsg.error.message}`
        } catch {
          return '生成失败：后端服务器返回异常'
        }
      }
      return `网络错误：无法连接到海螺桥接服务器 (${e.message})`
    }
  }

  // --- 注册父级指令 ---
  const parent = ctx.command('hailuo', '海螺 AI 语音合成')

  // --- 注册 list 指令 ---
  parent.subcommand('.list', '查看所有可用音色')
    .action(() => {
      const list = config.voices.map(v => {
        const aliasStr = v.aliases.length ? ` (别名: ${v.aliases.join(', ')})` : ''
        return `- ${v.name}${aliasStr}`
      }).join('\n')
      return `当前可用音色列表：\n${list}\n\n使用方法：hailuo.音色名 文字`
    })

  // --- 动态注册子指令 ---
  for (const voice of config.voices) {
    parent.subcommand(`.${voice.name} <text:text>`, `使用 ${voice.name} 生成语音`)
      .alias(...voice.aliases) // 注册别名
      .action(async ({ session }, text) => {
        if (!text) return '请输入要合成的文字'
        
        // 提示用户正在生成
        //await session.send(`正在使用 ${voice.name} 创作中...`)
        
        return await getSpeech(text, voice.name)
      })
  }
}