import { useCallback, type RefCallback } from 'react'

export default function Waveform({ stream, label }: { stream: MediaStream | null; label: string }) {
  const canvasRef = useCallback<RefCallback<HTMLCanvasElement>>((canvas) => {
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const width = canvas.clientWidth * window.devicePixelRatio
    const height = canvas.clientHeight * window.devicePixelRatio
    canvas.width = width
    canvas.height = height
    let audioContext: AudioContext | undefined
    let analyser: AnalyserNode | undefined
    let values: Uint8Array<ArrayBuffer> | undefined
    let frame = 0
    let disposed = false
    try {
      if (stream?.getAudioTracks().length) {
        audioContext = new AudioContext()
        void audioContext.resume()
        analyser = audioContext.createAnalyser()
        analyser.fftSize = 128
        audioContext.createMediaStreamSource(stream).connect(analyser)
        values = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
      }
    } catch { /* draw idle bars if audio analysis is unavailable */ }
    const draw = () => {
      if (disposed || document.hidden) return
      context.clearRect(0, 0, width, height)
      const bars = 30
      const gap = 3 * window.devicePixelRatio
      const barWidth = (width - gap * (bars - 1)) / bars
      if (analyser && values) analyser.getByteFrequencyData(values)
      for (let index = 0; index < bars; index += 1) {
        const value = values ? (values[(index * values.length / bars) | 0] ?? 0) / 255 : .12 + Math.abs(Math.sin(index * .4)) * .14
        const barHeight = Math.max(3 * window.devicePixelRatio, value * height * .92)
        context.fillStyle = stream ? '#3d8b6b' : '#b8c9bf'
        context.beginPath()
        context.roundRect(index * (barWidth + gap), (height - barHeight) / 2, barWidth, barHeight, 4)
        context.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    const visibility = () => {
      if (document.hidden) cancelAnimationFrame(frame)
      else frame = requestAnimationFrame(draw)
    }
    document.addEventListener('visibilitychange', visibility)
    frame = requestAnimationFrame(draw)
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', visibility)
      void audioContext?.close().catch(() => undefined)
    }
  }, [stream])

  return <div className="waveform-row"><span>{label}</span><canvas ref={canvasRef} aria-label={`${label} audio waveform`} /></div>
}
