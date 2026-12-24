const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

// Records a screen, window or tab, together with the voices of everyone in the call
export class Recorder {
  constructor(screen, onStop) {
    this.screen = screen;
    this.audio = new AudioContext();
    this.output = this.audio.createMediaStreamDestination();
    this.sources = new Map(); // audio track -> source

    const chunks = [];
    const stream = new MediaStream([...screen.getVideoTracks(), ...this.output.stream.getAudioTracks()]);
    this.media = new MediaRecorder(stream, { mimeType: TYPES.find((type) => MediaRecorder.isTypeSupported(type)) });
    this.media.ondataavailable = ({ data }) => data.size && chunks.push(data);
    this.media.onstop = () => {
      screen.getTracks().forEach((track) => track.stop());
      this.audio.close();
      onStop(new Blob(chunks, { type: this.media.mimeType.split(';')[0] }));
    };
    screen.getVideoTracks()[0].onended = () => this.stop(); // stopped from the browser's own bar
    this.media.start(1000);
  }

  // Call again whenever people join or leave
  setAudioTracks(tracks) {
    for (const [track, source] of this.sources) {
      if (tracks.includes(track)) continue;
      source.disconnect();
      this.sources.delete(track);
    }
    for (const track of tracks) {
      if (this.sources.has(track)) continue;
      const source = this.audio.createMediaStreamSource(new MediaStream([track]));
      source.connect(this.output);
      this.sources.set(track, source);
    }
  }

  stop() {
    if (this.media.state !== 'inactive') this.media.stop();
  }
}
