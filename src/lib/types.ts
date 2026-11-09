export type CouncilMode = 'quick' | 'live' | 'deep'
export type ModelId = 'chatgpt' | 'claude' | 'gemini' | 'grok' | 'deepseek' | 'grokbot'
export interface CouncilModel {
  id: ModelId
  name: string
  provider: string
  color: string
  initials: string
  enabled: boolean
}
export interface CouncilAnswer {
  modelId: ModelId
  body: string
  stance: string
  score: number
}