# Logic port status

Source of truth: https://github.com/jarvis799/Jarvis (native Kotlin app, ~700 files).
Target: this repository (React + Capacitor HUD with an Express engine in server/).

Every port keeps the original behaviour and names its source file, so a future
diff against the Kotlin original stays possible.

## Batch 1 — shipped

| Logic | Source file | Ported to | Wired in |
| --- | --- | --- | --- |
| Greeting fast path | agent/QuickGreetings.kt | server/logic/quickGreetings.ts | POST /api/chat (before the fast command router) |
| Memory retention policy | memory/MemoryRetention.kt | server/logic/memoryRetention.ts | addMemory() in server/jarvisEngine.ts |

## Already ported earlier

| Logic | Source file | Ported to |
| --- | --- | --- |
| Stop command matcher | voice/StopCommandMatcher.kt | src/utils/voiceIntelligence.ts |
| Intent classifier | voice/IntentClassifier.kt | src/utils/voiceIntelligence.ts |
| Wake phrase matcher | voice/WakePhraseMatcher.kt | src/utils/voiceIntelligence.ts |
| Input normalizer | util/InputNormalizer.kt | normalizeInput() in server/jarvisEngine.ts |
| Reply cleaner | util/ReplyCleaner.kt | cleanReply() in server/jarvisEngine.ts |
| Emotion engine | util/EmotionEngine.kt | observeEmotion() in server/jarvisEngine.ts |
| Long-term memory | agent/memory/UserMemory.kt | addMemory() / deleteMemory() |
| Command history | history/CommandHistory.kt | recordCommand() |
| Fast command table | automation/command/FastCommandRouter.kt | tryFastCommandRich() |

## Next batches (pure logic, portable)

- automation/command: CommandParser, MultiCommandParser, SpeechAddressFilter
- agent/planning: TaskPlanner, ParallelUniversePlanner
- agent/verification: ResultVerifier; agent/recovery: ErrorRecovery
- agent/team: AgentTeam; agent/tools: ToolOrchestrator
- agent/personas: SpecialistPersonas; agent/personality: DynamicPersonality
- personality: LearningEngine, ProactiveHelpEngine, SessionMemory
- runtime: FeatureRegistry / FeatureInstaller (remote feature packs)

## Android-only (cannot run in a web app)

Accessibility automation, screen capture and UI grounding, Vosk offline speech,
llama.cpp local models, lock screen, Gmail/WhatsApp automation, APK agent,
terminal (PRoot), charger and battery services, notification listeners.
