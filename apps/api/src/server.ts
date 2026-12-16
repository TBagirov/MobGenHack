import { createGenerator, createOllamaArchitectureModel } from '@iskra/generator'
import { localRecognizer } from './voice'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { buildApp } from './app'
const root = fileURLToPath(new URL('../../../', import.meta.url))
const env = resolve(root, '.env')
if (existsSync(env)) process.loadEnvFile(env)
const port = Number(process.env.PORT ?? 3000)
const dev = process.env.npm_lifecycle_event === 'dev'
const provider = process.env.GEN_PROVIDER ?? 'rules'
if (provider !== 'rules' && provider !== 'ollama')
  throw Error('GEN_PROVIDER должен быть rules или ollama')
const ollama = { model: process.env.OLLAMA_MODEL ?? '', url: process.env.OLLAMA_URL || undefined }
const generator = createGenerator(provider === 'rules' ? { provider } : { provider, ...ollama })
const architectureModel =
  provider === 'ollama' ? createOllamaArchitectureModel(ollama) : undefined
const app = buildApp({
  generator,
  architectureModel,
  recognize: process.env.STT_URL ? localRecognizer(process.env.STT_URL) : undefined,
  voiceTimeout: Number(process.env.STT_TIMEOUT_MS ?? 10000),
  dbPath: resolve(root, process.env.DB_PATH ?? 'data/iskra.sqlite'),
  origin: dev ? 'http://localhost:5173' : (process.env.APP_ORIGIN ?? `http://localhost:${port}`),
  staticDir: dev ? undefined : resolve(root, 'apps/web/dist'),
  timeout: Number(process.env.GEN_TIMEOUT_MS ?? 12000),
  limitScale: Number(process.env.LIMIT_SCALE ?? 1),
})
await app.listen({ port, host: '127.0.0.1' })
console.log(`Искра · http://localhost:${port}`)
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close())
