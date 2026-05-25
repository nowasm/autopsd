import type { AISuggestion, CocosComponentType } from '../psd/types'
import type { AIProvider } from '../../store/settingsStore'

export interface AIRequest {
  systemPrompt: string
  userPrompt: string
  imageUrl?: string // Base64 data URL of the composite image
}

export interface AIResponse {
  suggestions: AISuggestion[]
  /** 组件语义建议列表 */
  componentSuggestions?: ComponentSuggestion[]
  summary?: string
  rawContent: string
}

/**
 * 组件语义建议 - AI 识别的 UI 组件
 */
export interface ComponentSuggestion {
  /** 目标节点路径 */
  target: string
  /** 建议的组件类型 */
  component: CocosComponentType
  /** 置信度 0-1 */
  confidence: number
  /** 识别理由 */
  reason: string
}

export interface AIAdapter {
  name: string
  sendRequest: (
    request: AIRequest,
    apiKey: string,
    endpoint: string,
    model: string
  ) => Promise<AIResponse>
}

export async function parseAIResponse(content: string): Promise<AIResponse> {
  // Try to extract JSON from the response
  let jsonContent = content

  // Try to find JSON block in markdown code blocks
  const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (jsonMatch) {
    jsonContent = jsonMatch[1].trim()
  }

  // Try to find JSON object directly
  const objectMatch = jsonContent.match(/\{[\s\S]*\}/)
  if (objectMatch) {
    jsonContent = objectMatch[0]
  }

  // Try to fix incomplete JSON (common when response is truncated)
  let fixedJson = jsonContent.trim()
  
  // Count braces and brackets to check if JSON is incomplete
  const openBraces = (fixedJson.match(/\{/g) || []).length
  const closeBraces = (fixedJson.match(/\}/g) || []).length
  const openBrackets = (fixedJson.match(/\[/g) || []).length
  const closeBrackets = (fixedJson.match(/\]/g) || []).length
  
  // If JSON appears incomplete, try to extract complete suggestions
  if (openBraces > closeBraces || openBrackets > closeBrackets) {
    // Try to find and extract complete suggestion objects
    const suggestionsArrayMatch = fixedJson.match(/"suggestions"\s*:\s*\[([\s\S]*)/)
    
    if (suggestionsArrayMatch) {
      const suggestionsContent = suggestionsArrayMatch[1]
      const completeSuggestions: string[] = []
      
      // Simple regex to find complete JSON objects
      // Match objects that start with { and end with }
      let depth = 0
      let startIdx = -1
      let inString = false
      let escapeNext = false
      
      for (let i = 0; i < suggestionsContent.length; i++) {
        const char = suggestionsContent[i]
        
        if (escapeNext) {
          escapeNext = false
          continue
        }
        
        if (char === '\\') {
          escapeNext = true
          continue
        }
        
        if (char === '"') {
          inString = !inString
          continue
        }
        
        if (!inString) {
          if (char === '{') {
            if (depth === 0) {
              startIdx = i
            }
            depth++
          } else if (char === '}') {
            depth--
            if (depth === 0 && startIdx >= 0) {
              const objStr = suggestionsContent.substring(startIdx, i + 1)
              // Validate it's a complete object (has closing quote for reason)
              if (objStr.includes('"reason"') && objStr.match(/"reason"\s*:\s*"[^"]*"/)) {
                completeSuggestions.push(objStr)
              }
              startIdx = -1
            }
          }
        }
      }
      
      // If we found complete suggestions, rebuild the JSON
      if (completeSuggestions.length > 0) {
        const summaryMatch = fixedJson.match(/"summary"\s*:\s*"([^"]*)"/)
        const summary = summaryMatch ? summaryMatch[1] : '部分建议（响应可能被截断）'
        
        fixedJson = `{
  "suggestions": [
${completeSuggestions.map(s => '    ' + s).join(',\n')}
  ],
  "summary": "${summary}"
}`
      } else {
        // Fallback: try to close unclosed braces/brackets
        const missingBraces = openBraces - closeBraces
        const missingBrackets = openBrackets - closeBrackets
        // Remove incomplete trailing content
        const lastCompleteBrace = fixedJson.lastIndexOf('}')
        if (lastCompleteBrace > 0) {
          fixedJson = fixedJson.substring(0, lastCompleteBrace + 1)
          fixedJson += ']'.repeat(missingBrackets) + '}'.repeat(missingBraces)
        }
      }
    }
  }

  try {
    const parsed = JSON.parse(fixedJson)
    
    // 检测并转换旧格式（component_id 格式）为新格式（type/target/action 格式）
    let rawSuggestions = parsed.suggestions || []
    if (rawSuggestions.length > 0 && rawSuggestions[0].component_id && !rawSuggestions[0].type) {
      // 旧格式：将 component_tree 格式转换为 rename 建议
      console.warn('Detected old format (component_id), converting to new format')
      rawSuggestions = rawSuggestions.map((item: { 
        component_id: string; 
        component_type: string; 
        parent_id?: string;
        interactive?: boolean;
        reusable?: boolean;
      }) => ({
        type: 'rename',
        target: item.parent_id ? `${item.parent_id}/${item.component_id}` : item.component_id,
        action: { newName: item.component_id },
        reason: `建议命名为 ${item.component_id}，组件类型: ${item.component_type}`,
        confidence: 0.8,
        suggestComponent: item.component_type,
      }))
    }
    
    const suggestions: AISuggestion[] = rawSuggestions.map(
      (s: Partial<AISuggestion> & { confidence?: number; suggestComponent?: string }, index: number) => ({
        id: `suggestion_${index}`,
        type: s.type || 'rename',
        target: s.target || '',
        action: s.action || {},
        reason: s.reason || '',
        confidence: typeof s.confidence === 'number' ? s.confidence : undefined,
        suggestComponent: s.suggestComponent as CocosComponentType | undefined,
        applied: false,
        ignored: false,
      })
    )

    // 解析组件语义建议
    const componentSuggestions: ComponentSuggestion[] = (parsed.componentSuggestions || parsed.components || []).map(
      (c: Partial<ComponentSuggestion>) => ({
        target: c.target || '',
        component: (c.component || 'Node') as CocosComponentType,
        confidence: typeof c.confidence === 'number' ? c.confidence : 0.5,
        reason: c.reason || ''
      })
    )

    return {
      suggestions,
      componentSuggestions: componentSuggestions.length > 0 ? componentSuggestions : undefined,
      summary: parsed.summary,
      rawContent: content,
    }
  } catch (error) {
    console.error('Failed to parse AI response:', content)
    console.error('Parse error:', error)
    // Try to extract partial suggestions from incomplete JSON
    try {
      // Try to extract suggestions array even if JSON is incomplete
      const suggestionsMatch = jsonContent.match(/"suggestions"\s*:\s*\[([\s\S]*?)\]/)
      if (suggestionsMatch) {
        // Try to parse individual suggestion objects
        const suggestionMatches = suggestionsMatch[1].match(/\{[^}]*"type"[^}]*\}/g)
        if (suggestionMatches && suggestionMatches.length > 0) {
          const partialSuggestions: AISuggestion[] = []
          suggestionMatches.forEach((match, index) => {
            try {
              const suggestion = JSON.parse(match + '}')
              partialSuggestions.push({
                id: `suggestion_${index}`,
                type: suggestion.type || 'rename',
                target: suggestion.target || '',
                action: suggestion.action || {},
                reason: suggestion.reason || '',
                confidence: typeof suggestion.confidence === 'number' ? suggestion.confidence : undefined,
                suggestComponent: suggestion.suggestComponent as CocosComponentType | undefined,
                applied: false,
                ignored: false,
              })
            } catch {
              // Skip invalid suggestions
            }
          })
          
          if (partialSuggestions.length > 0) {
            return {
              suggestions: partialSuggestions,
              summary: '注意：响应可能被截断，部分建议可能不完整',
              rawContent: content,
            }
          }
        }
      }
    } catch {
      // Fall through to error
    }
    
    // 非 JSON 响应（如自由文本 / Markdown）不视为致命错误 —— 这条路径也
    // 被「UI 功能实装提示词」等期望 Markdown 输出的功能复用，原始内容通过
    // rawContent 返回，调用方按需取用。
    console.warn('[parseAIResponse] AI 响应不是合法 JSON，按纯文本返回 rawContent')
    return {
      suggestions: [],
      summary: undefined,
      rawContent: content,
    }
  }
}

// OpenAI Adapter
export const openaiAdapter: AIAdapter = {
  name: 'OpenAI',
  async sendRequest(request, apiKey, endpoint, model) {
    const url = `${endpoint}/chat/completions`

    // Build user message content
    const userContent: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
      { type: 'text', text: request.userPrompt },
    ]

    // Add image if provided
    if (request.imageUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: request.imageUrl },
      })
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: userContent.length === 1 ? request.userPrompt : userContent },
        ],
        temperature: 0.7,
        max_tokens: 4096,
      }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      console.error('OpenAI API Error:', { error, status: response.status, errorCode, errorMessage })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content || ''

    return parseAIResponse(content)
  },
}

// Claude Adapter
export const claudeAdapter: AIAdapter = {
  name: 'Claude',
  async sendRequest(request, apiKey, endpoint, model) {
    const url = `${endpoint}/messages`

    // Build user message content for Claude
    // Claude uses a different format: content is an array of text/image blocks
    const userContent: Array<{ type: string; text?: string; source?: { type: string; media_type: string; data: string } }> = [
      { type: 'text', text: request.userPrompt },
    ]

    // Add image if provided (Claude supports base64 images)
    if (request.imageUrl) {
      // Extract base64 data from data URL
      const base64Data = request.imageUrl.split(',')[1] || request.imageUrl
      const mimeType = request.imageUrl.match(/data:([^;]+)/)?.[1] || 'image/png'
      
      userContent.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: mimeType,
          data: base64Data,
        },
      })
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: request.systemPrompt,
        messages: [{ role: 'user', content: userContent.length === 1 ? request.userPrompt : userContent }],
      }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      console.error('Claude API Error:', { error, status: response.status, errorCode, errorMessage })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    const content = data.content?.[0]?.text || ''

    return parseAIResponse(content)
  },
}

// GLM Adapter (compatible with OpenAI format)
// 支持 GLM-4.6V 系列的多模态图片理解
// 参考文档: https://docs.bigmodel.cn/cn/guide/models/vlm/glm-4.6v
export const glmAdapter: AIAdapter = {
  name: 'GLM',
  async sendRequest(request, apiKey, endpoint, model) {
    const url = `${endpoint}/chat/completions`

    // 检查是否为视觉模型（GLM-4.6V 系列支持图片）
    const isVisionModel = model.includes('4.6v') || model.includes('4.1v') || model.toLowerCase().includes('vision')

    // Build user message content
    // GLM-4.6V 使用与 OpenAI 兼容的格式
    type MessageContent = { type: string; text?: string; image_url?: { url: string } }
    let userContent: string | MessageContent[]

    if (isVisionModel && request.imageUrl) {
      // 多模态请求：图片 + 文本
      userContent = [
        {
          type: 'image_url',
          image_url: { url: request.imageUrl },
        },
        {
          type: 'text',
          text: request.userPrompt,
        },
      ]
    } else {
      // 纯文本请求
      userContent = request.userPrompt
    }

    // Build messages array
    const messages: Array<{ role: string; content: string | MessageContent[] }> = []
    
    // Add system prompt if provided
    if (request.systemPrompt) {
      messages.push({
        role: 'system',
        content: request.systemPrompt,
      })
    }
    
    // Add user message
    messages.push({
      role: 'user',
      content: userContent,
    })

    // Build request body with minimal required parameters
    const requestBody: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.7,
      max_tokens: 8192,
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      
      // If error is 1210, try alternative format without system message
      if (errorCode === 1210 && request.systemPrompt) {
        console.warn('GLM API rejected system message, trying alternative format')
        
        // Try merging system prompt into user message
        // 对于多模态请求，需要保持正确的格式
        let alternativeContent: string | MessageContent[]
        if (isVisionModel && request.imageUrl) {
          alternativeContent = [
            {
              type: 'image_url',
              image_url: { url: request.imageUrl },
            },
            {
              type: 'text',
              text: `${request.systemPrompt}\n\n${request.userPrompt}`,
            },
          ]
        } else {
          alternativeContent = `${request.systemPrompt}\n\n${request.userPrompt}`
        }
        
        const alternativeMessages = [
          {
            role: 'user',
            content: alternativeContent,
          },
        ]
        
        const retryResponse = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: alternativeMessages,
            temperature: 0.7,
            max_tokens: 8192,
          }),
        })
        
        if (!retryResponse.ok) {
          const retryError = await retryResponse.json().catch(() => ({}))
          const retryErrorMessage = retryError.error?.message || retryError.message || `API请求失败: ${retryResponse.status}`
          const retryErrorCode = retryError.error?.code || retryError.code
          console.error('GLM API Retry Error:', { 
            error: retryError, 
            status: retryResponse.status, 
            errorCode: retryErrorCode, 
            errorMessage: retryErrorMessage,
            requestBody: JSON.stringify({
              model,
              messages: alternativeMessages,
              temperature: 0.7,
              max_tokens: 8192,
            }, null, 2)
          })
          throw new Error(
            retryErrorCode ? `[${retryErrorCode}] ${retryErrorMessage}` : retryErrorMessage
          )
        }
        
        const retryData = await retryResponse.json()
        const content = retryData.choices?.[0]?.message?.content || ''
        return parseAIResponse(content)
      }
      
      console.error('GLM API Error:', { 
        error, 
        status: response.status, 
        errorCode, 
        errorMessage,
        requestBody: JSON.stringify(requestBody, null, 2)
      })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content || ''
    
    // Check if response was truncated
    const finishReason = data.choices?.[0]?.finish_reason
    if (finishReason === 'length') {
      console.warn('GLM response was truncated (finish_reason: length)')
    }

    return parseAIResponse(content)
  },
}

// Gemini Adapter (Google AI)
export const geminiAdapter: AIAdapter = {
  name: 'Gemini',
  async sendRequest(request, apiKey, endpoint, model) {
    // Gemini API uses a different format
    // Endpoint format: https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
    const url = `${endpoint}/models/${model}:generateContent?key=${apiKey}`

    // Build content parts for Gemini
    const userParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
      { text: request.userPrompt },
    ]

    // Add image if provided (Gemini supports inline base64 images)
    if (request.imageUrl) {
      // Extract base64 data from data URL
      const base64Data = request.imageUrl.split(',')[1] || request.imageUrl
      const mimeType = request.imageUrl.match(/data:([^;]+)/)?.[1] || 'image/png'
      
      userParts.push({
        inlineData: {
          mimeType,
          data: base64Data,
        },
      })
    }

    const requestBody: Record<string, unknown> = {
      contents: [
        {
          role: 'user',
          parts: userParts,
        },
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 8192,
      },
    }

    // Add system instruction if provided
    if (request.systemPrompt) {
      requestBody.systemInstruction = {
        parts: [{ text: request.systemPrompt }],
      }
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      console.error('Gemini API Error:', { error, status: response.status, errorCode, errorMessage })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    
    // Extract content from Gemini response format
    // Response format: { candidates: [{ content: { parts: [{ text: "..." }] } }] }
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text || ''
    
    // Check if response was truncated
    const finishReason = data.candidates?.[0]?.finishReason
    if (finishReason === 'MAX_TOKENS') {
      console.warn('Gemini response was truncated (finishReason: MAX_TOKENS)')
    }

    return parseAIResponse(content)
  },
}

// 豆包 Adapter (火山方舟 Responses API)
// 参考文档: https://www.volcengine.com/docs/82379/1399008
export const doubaoAdapter: AIAdapter = {
  name: 'Doubao',
  async sendRequest(request, apiKey, endpoint, model) {
    // 豆包使用 Responses API 格式
    const url = `${endpoint}/responses`

    // Build input content for Doubao
    // 豆包使用 input_image 和 input_text 类型
    type InputContent = { type: string; text?: string; image_url?: string }
    const inputContent: InputContent[] = []

    // Add image first if provided (豆包要求图片在前)
    if (request.imageUrl) {
      inputContent.push({
        type: 'input_image',
        image_url: request.imageUrl,
      })
    }

    // Add text content (combine system prompt and user prompt)
    const fullPrompt = request.systemPrompt 
      ? `${request.systemPrompt}\n\n${request.userPrompt}`
      : request.userPrompt
    
    inputContent.push({
      type: 'input_text',
      text: fullPrompt,
    })

    const requestBody = {
      model,
      input: [
        {
          role: 'user',
          content: inputContent,
        },
      ],
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      console.error('Doubao API Error:', { error, status: response.status, errorCode, errorMessage })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    
    // 豆包 Responses API 返回格式
    // { output: [{ type: "message", content: [{ type: "output_text", text: "..." }] }] }
    let content = ''
    if (data.output && Array.isArray(data.output)) {
      for (const item of data.output) {
        if (item.type === 'message' && item.content) {
          for (const c of item.content) {
            if (c.type === 'output_text' && c.text) {
              content += c.text
            }
          }
        }
      }
    }
    
    // Fallback: 尝试其他可能的响应格式
    if (!content) {
      content = data.choices?.[0]?.message?.content || 
                data.result?.output?.text ||
                data.output?.[0]?.content?.[0]?.text ||
                ''
    }

    if (!content) {
      console.error('Doubao response format unexpected:', data)
      throw new Error('豆包 API 返回格式异常，无法解析响应内容')
    }

    return parseAIResponse(content)
  },
}

// Kimi Adapter (OpenAI-compatible format)
// Kimi API 使用与 OpenAI 兼容的格式
// 参考文档: https://platform.moonshot.cn/docs/api-reference
export const kimiAdapter: AIAdapter = {
  name: 'Kimi',
  async sendRequest(request, apiKey, endpoint, model) {
    const url = `${endpoint}/chat/completions`

    // Build user message content
    const userContent: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
      { type: 'text', text: request.userPrompt },
    ]

    // Add image if provided
    if (request.imageUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: request.imageUrl },
      })
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: userContent.length === 1 ? request.userPrompt : userContent },
        ],
        temperature: 0.7,
        max_tokens: 4096,
      }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const errorMessage = error.error?.message || error.message || `API请求失败: ${response.status}`
      const errorCode = error.error?.code || error.code
      console.error('Kimi API Error:', { error, status: response.status, errorCode, errorMessage })
      throw new Error(
        errorCode ? `[${errorCode}] ${errorMessage}` : errorMessage
      )
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content || ''

    return parseAIResponse(content)
  },
}

// Claude CLI Adapter — 通过 Vite 中间件 /api/claude-cli 调用本地 `claude` 命令行
// 不发起远程 HTTP 请求；apiKey 字段留空（CLI 使用本机已登录的凭据），
// endpoint 字段被复用为 CLI 可执行文件路径，model 透传给 --model
export const claudeCliAdapter: AIAdapter = {
  name: 'Claude CLI',
  async sendRequest(request, _apiKey, endpoint, model) {
    let imageBase64: string | undefined
    let imageMime: string | undefined
    if (request.imageUrl) {
      const match = request.imageUrl.match(/^data:([^;]+);base64,(.+)$/)
      if (match) {
        imageMime = match[1]
        imageBase64 = match[2]
      } else {
        imageBase64 = request.imageUrl
        imageMime = 'image/png'
      }
    }

    const response = await fetch('/api/claude-cli', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemPrompt: request.systemPrompt,
        userPrompt: request.userPrompt,
        model,
        cliPath: endpoint || 'claude',
        imageBase64,
        imageMime,
      }),
    })

    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      const detail = error.stderr ? `\n${error.stderr}` : ''
      const message = error.error || `Claude CLI 调用失败: HTTP ${response.status}`
      console.error('Claude CLI Error:', { error, status: response.status })
      throw new Error(`${message}${detail}`)
    }

    const data = await response.json()
    const content: string = data.content || ''
    if (!content) {
      throw new Error('Claude CLI 未返回任何内容，请检查 CLI 是否可用且已登录')
    }
    return parseAIResponse(content)
  },
}

// Custom OpenAI-compatible Adapter
export const customAdapter: AIAdapter = {
  name: 'Custom',
  async sendRequest(request, apiKey, endpoint, model) {
    // Use OpenAI-compatible format for custom endpoints
    return openaiAdapter.sendRequest(request, apiKey, endpoint, model)
  },
}

export function getAdapter(provider: AIProvider): AIAdapter {
  switch (provider) {
    case 'openai':
      return openaiAdapter
    case 'claude':
      return claudeAdapter
    case 'claude-cli':
      return claudeCliAdapter
    case 'gemini':
      return geminiAdapter
    case 'glm':
      return glmAdapter
    case 'doubao':
      return doubaoAdapter
    case 'kimi':
      return kimiAdapter
    case 'custom':
      return customAdapter
    default:
      return openaiAdapter
  }
}

export function getDefaultEndpoint(provider: AIProvider): string {
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1'
    case 'claude':
      return 'https://api.anthropic.com/v1'
    case 'claude-cli':
      return 'claude'
    case 'gemini':
      return 'https://generativelanguage.googleapis.com/v1beta'
    case 'glm':
      return 'https://open.bigmodel.cn/api/paas/v4'
    case 'doubao':
      return 'https://ark.cn-beijing.volces.com/api/v3'
    case 'kimi':
      return 'https://api.moonshot.cn/v1'
    case 'custom':
      return ''
    default:
      return 'https://api.openai.com/v1'
  }
}
