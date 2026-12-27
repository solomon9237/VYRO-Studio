import { Mic, RotateCcw, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatClock } from '../../core/time.ts';
import { Button } from '../ui/controls.tsx';

const TYPES: [type: string, extension: string][] = [['audio/mp4', 'm4a'], ['audio/webm;codecs=opus', 'webm'], ['audio/ogg', 'ogg']];

interface Recording {
  recorder: MediaRecorder;
  stream: MediaStream;
}

function reasonFor(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'The microphone is blocked. Allow it for this site in your browser settings, then try again.';
  if (name === 'NotFoundError') return 'No microphone was found on this device.';
  return 'Recording could not start. Another app may be using the microphone.';
}

/** Records on this device only. Nothing is sent anywhere. */
export function VoiceRecorder({ action, onUse }: { action: string; onUse: (file: File) => void }) {
  const [state, setState] = useState<'ready' | 'recording' | 'done'>('ready');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState('');
  const [result, setResult] = useState<{ file: File; url: string } | null>(null);
  const active = useRef<Recording | null>(null);
  const level = useRef<HTMLSpanElement>(null);

  const release = () => {
    active.current?.stream.getTracks().forEach((track) => track.stop());
    active.current = null;
  };
  useEffect(() => () => {
    const recorder = active.current?.recorder;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    release();
  }, []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  useEffect(() => {
    if (state !== 'recording' || !active.current) return;
    const began = performance.now();
    const context = new AudioContext();
    const meter = context.createAnalyser();
    meter.fftSize = 512;
    context.createMediaStreamSource(active.current.stream).connect(meter);
    const samples = new Uint8Array(meter.fftSize);
    let request = 0;
    const update = () => {
      meter.getByteTimeDomainData(samples);
      const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample - 128)), 0) / 128;
      if (level.current) level.current.style.transform = `scale(${1 + Math.min(1, loudest * 1.6) * 0.5})`;
      setSeconds(Math.floor((performance.now() - began) / 1000));
      request = requestAnimationFrame(update);
    };
    update();
    return () => {
      cancelAnimationFrame(request);
      void context.close();
    };
  }, [state]);

  const start = async () => {
    setProblem('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const [type, extension] = TYPES.find(([name]) => MediaRecorder.isTypeSupported(name)) ?? ['', 'webm'];
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const parts: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size > 0) parts.push(data); };
      recorder.onstop = () => {
        release();
        const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replaceAll(':', '.');
        const file = new File(parts, `Voice ${time}.${extension}`, { type: (recorder.mimeType || type).split(';')[0] ?? '' });
        setResult({ file, url: URL.createObjectURL(file) });
        setState('done');
      };
      active.current = { recorder, stream };
      recorder.start(1000);
      setSeconds(0);
      setState('recording');
    } catch (error) {
      release();
      setProblem(reasonFor(error));
    }
  };

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return <p className="text-sm text-dim">This browser cannot record. Try the latest Chrome or Safari.</p>;
  }
  return (
    <div className="flex flex-col items-center gap-4 py-2 text-center">
      {state === 'done' && result ? (
        <>
          <audio controls src={result.url} aria-label="Your recording" className="w-full" />
          <div className="flex w-full flex-wrap justify-center gap-2">
            <Button onClick={() => { setResult(null); setSeconds(0); setState('ready'); }}><RotateCcw size={16} aria-hidden />Record again</Button>
            <Button primary onClick={() => onUse(result.file)}>{action}</Button>
          </div>
        </>
      ) : (
        <>
          <span className="relative grid size-32 place-items-center">
            {state === 'recording' && <span ref={level} aria-hidden className="absolute size-20 rounded-full bg-gold/25" />}
            <button type="button" aria-label={state === 'recording' ? 'Stop recording' : 'Start recording'} onClick={() => (state === 'recording' ? active.current?.recorder.stop() : void start())} className="relative grid size-20 place-items-center rounded-full bg-gold text-stage hover:bg-glow">
              {state === 'recording' ? <Square size={26} aria-hidden fill="currentColor" /> : <Mic size={30} aria-hidden />}
            </button>
          </span>
          <p role="timer" className="text-lg tabular-nums">{formatClock(seconds)}</p>
          <p className="text-sm text-dim">{state === 'recording' ? 'Tap to stop.' : 'Tap to record. It stays on this device.'}</p>
        </>
      )}
      {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}
    </div>
  );
}
