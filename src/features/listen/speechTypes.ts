/** An episode being written down on this computer (desktop/speech.ts). */
export interface TranscriptJob {
  id: string
  title: string
  /** In the order they come: the episode's copy, the program, its model (once), then the words. */
  stage: 'waiting' | 'episode' | 'starting' | 'model' | 'words' | 'done' | 'failed'
  /** Of the stage, 0 to 1. */
  done: number
  error?: string
}

export interface SpeechStatus {
  /** Whether uv, which runs the transcriber, is installed. */
  able: boolean
  /** Whether the speech model has been downloaded. */
  model: boolean
  jobs: TranscriptJob[]
}
