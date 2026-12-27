export interface Health {
  worker: boolean;
  ffmpeg: boolean;
  whisper: boolean;
  claude: boolean;
  gemini: boolean;
  /** VieNeu-TTS sidecar installed (Vietnamese voices). English Kokoro voices always work. */
  voicesVi: boolean;
}
