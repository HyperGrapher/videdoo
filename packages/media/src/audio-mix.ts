/**
 * The teacher's audio (plan/05 "Audio mix"): program audio (mic + system audio) goes to the
 * student; the recording mix is the program audio plus the student's voice. Both tracks always
 * exist, silent when nothing is plugged in, so the call and the recording stay valid.
 */
export class ProgramAudio {
  readonly context: AudioContext;
  private readonly program: MediaStreamAudioDestinationNode;
  private readonly recording: MediaStreamAudioDestinationNode;
  private readonly micGain: GainNode;
  private readonly systemGain: GainNode;
  private readonly studentGain: GainNode;
  private readonly programBus: GainNode;
  private readonly silence: ConstantSourceNode;
  private inputs = new Map<'mic' | 'system' | 'student', MediaStreamAudioSourceNode>();

  constructor(context: AudioContext = new AudioContext()) {
    this.context = context;
    this.program = context.createMediaStreamDestination();
    this.recording = context.createMediaStreamDestination();
    this.micGain = context.createGain();
    this.systemGain = context.createGain();
    this.studentGain = context.createGain();
    this.programBus = context.createGain();
    this.micGain.connect(this.programBus);
    this.systemGain.connect(this.programBus);
    this.programBus.connect(this.program);
    // The recording hears what the student hears from the teacher, plus the student.
    this.programBus.connect(this.recording);
    this.studentGain.connect(this.recording);
    // A silent source keeps both tracks producing samples with no microphone.
    this.silence = context.createConstantSource();
    this.silence.offset.value = 0;
    this.silence.connect(this.programBus);
    this.silence.start();
  }

  /** Sent to the student (mic + system audio). */
  get programTrack(): MediaStreamTrack {
    return this.program.stream.getAudioTracks()[0]!;
  }

  /** For the recorder: program audio + the student's incoming audio. */
  get recordingTrack(): MediaStreamTrack {
    return this.recording.stream.getAudioTracks()[0]!;
  }

  /** Browsers start the context suspended until a user gesture; call this from a click handler. */
  async resume(): Promise<void> {
    if (this.context.state !== 'running') await this.context.resume();
  }

  setMic(stream: MediaStream | null): void {
    this.setInput('mic', stream, this.micGain);
  }

  setSystemAudio(stream: MediaStream | null): void {
    this.setInput('system', stream, this.systemGain);
  }

  setStudentAudio(stream: MediaStream | null): void {
    this.setInput('student', stream, this.studentGain);
  }

  setMicMuted(muted: boolean): void {
    this.micGain.gain.value = muted ? 0 : 1;
  }

  private setInput(
    name: 'mic' | 'system' | 'student',
    stream: MediaStream | null,
    gain: GainNode,
  ): void {
    this.inputs.get(name)?.disconnect();
    this.inputs.delete(name);
    if (!stream || stream.getAudioTracks().length === 0) return;
    const source = this.context.createMediaStreamSource(stream);
    source.connect(gain);
    this.inputs.set(name, source);
  }

  dispose(): void {
    for (const source of this.inputs.values()) source.disconnect();
    this.inputs.clear();
    this.silence.stop();
    void this.context.close();
  }
}
