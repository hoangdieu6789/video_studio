export interface Health {
  worker: boolean;
  ffmpeg: boolean;
  whisper: boolean;
  /** Claude Code CLI installed and logged in. */
  claude: boolean;
  claudeInstalled: boolean;
  gemini: boolean;
  /** VieNeu-TTS sidecar installed (Vietnamese voices). English Kokoro voices always work. */
  voicesVi: boolean;
}
