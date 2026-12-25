# Voice-Enabled Ask the Match & Cricket TTS Architecture (B3)

Krikbuzz Live adds browser-native voice question input and cricket-aware spoken answers on top of Module 10's verified Ask the Match backend without sending raw microphone audio to backend APIs or LLM providers.

## Voice Question Answering Flow

```mermaid
sequenceDiagram
    participant User as "Fan"
    participant UI as "QuestionInput & Voice Hooks"
    participant BrowserSR as "Web Speech Recognition"
    participant AskAPI as "POST /api/matches/:id/ask"
    participant TTS as "speechSynthesis (Cricket Formatter)"

    User->>UI: "Click Microphone icon (explicit opt-in)"
    UI->>User: "Show audio-processing privacy disclosure (first use)"
    User->>BrowserSR: "Speak question (e.g. Who is the top scorer?)"
    BrowserSR-->>UI: "Interim -> Editable Final Transcript"
    User->>AskAPI: "Confirm/Edit -> Submit text question"
    AskAPI-->>UI: "Grounded verified answer from PostgreSQL"
    User->>TTS: "Optional click Listen to answer"
    TTS-->>User: "Reads 17.2 overs as 17 overs and 2 balls"
```

## Key Design & Privacy Guarantees

- **Zero Audio Storage or Server Upload:** Only recognized question text (`string`) is sent to `POST /api/matches/:id/ask`. Raw microphone streams never leave the browser SpeechRecognition engine to Krikbuzz servers or Groq.
- **Explicit Privacy Notice:** Before activating speech recognition on first use, UI explains that the browser's built-in speech recognition service may process audio externally and that Krikbuzz sends only the recognized text.
- **Multilingual Support (`en-IN`, `en-US`, `hi-IN`, `te-IN`):** Stored locally in `localStorage`; integrated seamlessly with Module 10's English/Hindi/Hinglish/Telugu intent matching. Unsupported browser languages return helpful UI fallback messages without fake transcription.
- **Deterministic Cricket TTS Formatter (`formatCricketAnswerForSpeech`):**
  - Converts `17.2 overs` / `17.2 ov` -> `17 overs and 2 balls` (`0.1 ov` -> `0 overs and 1 ball`, `1.0 overs` -> `1 over`).
  - Converts `156/4` -> `156 for 4`.
  - Preserves decimal statistics (`9.25` run rate, economy, strike rate) untouched.
  - Default `autoSpeakAnswers: false` and `autoSubmitTranscript: false` so users review transcripts before sending and listen intentionally.
  - Active TTS playback automatically cancels when recording starts, a new answer is selected, or the component unmounts.
- **Accessibility:** Honors `prefers-reduced-motion` (`useReducedMotion()`), uses `role="status"` / `role="alert"` ARIA live announcements, clear Stop/Cancel controls, and no fabricated audio waveforms.
