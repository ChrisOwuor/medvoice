importScripts(new URL('./lame.min.js', self.location.href).toString())

let encoder

function emitMp3(data) {
  if (!data.length) return
  const chunk = data.slice().buffer
  self.postMessage({ type: 'data', chunk }, [chunk])
}

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      if (![32000, 44100, 48000].includes(data.sampleRate)) throw new Error(`Unsupported MP3 sample rate: ${data.sampleRate}`)
      encoder = new self.lamejs.Mp3Encoder(1, data.sampleRate, 96)
      self.postMessage({ type: 'ready' })
      return
    }

    if (!encoder) throw new Error('The MP3 encoder is not ready.')
    if (data.type === 'encode') {
      const samples = new Float32Array(data.samples)
      const pcm = new Int16Array(samples.length)
      for (let index = 0; index < samples.length; index += 1) {
        const sample = Math.max(-1, Math.min(1, samples[index]))
        pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
      }
      emitMp3(encoder.encodeBuffer(pcm))
      return
    }

    emitMp3(encoder.flush())
    encoder = undefined
    self.postMessage({ type: 'done' })
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'MP3 encoding failed.' })
  }
}
