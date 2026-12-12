import { useRef, useState } from 'react';
import { io } from 'socket.io-client';

export default function VoiceTest() {
  const [state, setState] = useState('idle');
  const [url, setUrl] = useState('');
  const audio = useRef<HTMLAudioElement | null>(null);
  const mix = useRef<MediaStreamAudioDestinationNode | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  async function join() {
    const room = 'test';
    const socket = io('http://localhost:4001');
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    mic.getTracks().forEach((t) => pc.addTrack(t, mic));
    pc.onicecandidate = (e) => e.candidate && socket.emit('signal', room, { candidate: e.candidate });
    pc.onconnectionstatechange = () => setState(pc.connectionState);

    const ctx = new AudioContext();
    mix.current = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(mic).connect(mix.current);
    pc.ontrack = (e) => {
      audio.current!.srcObject = e.streams[0];
      ctx.createMediaStreamSource(e.streams[0]).connect(mix.current!);
    };

    socket.on('ready', async () => {
      await pc.setLocalDescription(await pc.createOffer());
      socket.emit('signal', room, { sdp: pc.localDescription });
    });
    socket.on('signal', async (d) => {
      if (d.sdp) {
        await pc.setRemoteDescription(d.sdp);
        if (d.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          socket.emit('signal', room, { sdp: pc.localDescription });
        }
      } else if (d.candidate) await pc.addIceCandidate(d.candidate);
    });
    socket.emit('join', room);
    setState('waiting');
  }

  function record() {
    chunks.current = [];
    rec.current = new MediaRecorder(mix.current!.stream, { mimeType: 'audio/webm;codecs=opus' });
    rec.current.ondataavailable = (e) => chunks.current.push(e.data);
    rec.current.onstop = () =>
      setUrl(URL.createObjectURL(new Blob(chunks.current, { type: 'audio/webm' })));
    rec.current.start(3000);
    setState('recording');
  }

  return (
    <div style={{ padding: 24 }}>
      <p>State: {state}</p>
      <button onClick={join}>Join call</button>{' '}
      <button onClick={record}>Record</button>{' '}
      <button onClick={() => rec.current?.stop()}>Stop</button>
      <audio ref={audio} autoPlay />
      {url && (
        <p>
          <audio src={url} controls /> <a href={url} download="test.webm">Download</a>
        </p>
      )}
    </div>
  );
}