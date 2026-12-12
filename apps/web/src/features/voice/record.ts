const formats = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']
const stopTracks = (stream: MediaStream) => {
  for (const t of stream.getTracks()) t.stop()
}

export async function record(signal: AbortSignal, onStart: (stop: () => void) => void) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    throw new Error('В этом браузере нет записи. Напиши идею или выбери её.')
  const mimeType = formats.find((type) => MediaRecorder.isTypeSupported(type))
  if (!mimeType) throw new Error('Попробуй другой браузер или напиши идею.')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  try {
    signal.throwIfAborted()
    const recorder = new MediaRecorder(stream, { mimeType })
    return await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = []
      function stop() {
        if (recorder.state !== 'inactive') recorder.stop()
      }
      const timer = window.setTimeout(stop, 8000)
      function abort() {
        finish()
        stop()
        reject(signal.reason)
      }
      function finish() {
        window.clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        recorder.ondataavailable = null
        recorder.onstop = null
        recorder.onerror = null
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onstop = () => {
        finish()
        if (!chunks.length) {
          reject(new Error('Не слышно. Попробуй ещё раз.'))
          return
        }
        resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }))
      }
      recorder.onerror = () => {
        finish()
        reject(new Error('Запись прервалась. Попробуй ещё раз.'))
      }
      signal.addEventListener('abort', abort, { once: true })
      try {
        recorder.start()
        onStart(stop)
      } catch (error) {
        finish()
        reject(error)
      }
    })
  } finally {
    stopTracks(stream)
  }
}
