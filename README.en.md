# Decky-Sage

[Português](README.md) · [English](README.en.md) · [Español](README.es.md)

AI assistant for games on SteamOS, built for Decky Loader. It works with Gemini, OpenRouter and Groq, switching between them automatically.

> Decky-Sage used to be Decky-Gemi. On first run it copies the key, settings and history from the old folder.

## Screenshots

The photos were taken during the Decky-Gemi phase, before the rename.

| | |
|---|---|
| ![Chat with screenshot and answer](docs/screenshots/screenshot-01-chat-print.jpg) | ![Game shortcuts](docs/screenshots/screenshot-02-shortcuts.jpg) |
| Question with an attached screenshot and the answer in the chat | Collapsible game shortcuts and the No spoilers button |
| ![Settings questionnaire](docs/screenshots/screenshot-03-questionnaire.jpg) | ![Performance analysis](docs/screenshots/screenshot-04-performance.jpg) |
| Best settings questionnaire | Performance analysis with the game badge and fixed header |

## Features

- Chat in the quick access menu and in full screen, with the running game shown at the top.
- **One chat per game**: opening a game opens its own chat, and coming back continues where you left off until you tap Clear. With no game open, the general chat is used. The AI receives only a short summary of the latest messages, to spend less quota.
- Questions by text, by **audio** (recorded through PipeWire/PulseAudio) and with a **screenshot** attached, which is deleted from the device after sending.
- Game shortcuts that take the screenshot for you: What is this on screen, and what does it do?, How does this work?, Where do I go now?, How do I beat this?, What is my next objective?
- Every question tells the AI your real device (name, SteamOS, screen and RAM), so answers fit your handheld, not just the Steam Deck.
- **Optimize game**: per-game questionnaire (resolution, target FPS 30–120, frame generation, upscaler, priority and optional symptom) measured via gamescope; no symptom builds settings for the target, a symptom points out the bottleneck. The measurement timer shows in chat as a system message, with the result (FPS, 1% low, GPU) before the answer.
- The analysis computes objective findings (temperature at 90 °C or more, FPS below the target, stutter, saturated GPU, CPU-bound, power limit, full RAM) and the AI suggests adjustments by expected effect. It checks the game's **ProtonDB** summary (tier, score and reports) and has a button to open the page.
- Answer style (Short, Normal or Detailed) and a No spoilers mode.
- **Automatic model and AI switch** when the quota runs out, with a notice in the chat and the option to pick another model.
- Stop and Copy buttons, plus a notification when the answer arrives with the menu closed.
- **Editable automatic messages** (General tab in Settings): up to 20, with defaults you can restore and an optional screenshot on the ones you create. Optimize game is fixed.
- Languages: Portuguese, English and Spanish (automatic from Steam or chosen in Settings).

## Installation

1. Download the ZIP from the latest release.
2. In Decky, use **Install plugin from ZIP** and pick the file.

## API key

Get a free key at https://aistudio.google.com/apikey and paste it in **Settings → API key**. You can also import an `.ini` file from Downloads:

```
GEMINI_API_KEY=your_key
GEMINI_MODEL=gemini-3.8-flash
```

On the free tier Google may use your questions to improve its products, and each model has a daily limit. Gemini's Google Search is off by default.

## Extra AIs and fallback

Use **+** in Settings to add OpenRouter and Groq (typed key or `.ini` with `OPENROUTER_API_KEY` / `GROQ_API_KEY`). On quota, errors or slowness the plugin moves to the next one, following **Fallback order**. Audio and Google Search are Gemini only; Groq is text only. On free tiers, questions and screenshots may be logged or used by the models.

## MangoHud in the performance analysis

Real FPS comes from the MangoHud log, so it is required for the analysis. If it is not active in the running game, the plugin warns you before starting and offers **Set up and restart game**:

- The game has to close and open again. The plugin asks whether you saved before restarting.
- MangoHud is merged into the launch options the game already has, without deleting anything. If you prefer, use the **Copy** button and paste the command by hand.
- After each analysis the log is emptied, so you can change a setting and analyze again without restarting.
- When the game is closed or restarted, the original options come back and the log is deleted.

## Roadmap

**Delivered**
- [x] Chat in the quick access menu and full screen; audio; screenshot; history
- [x] Game shortcuts, settings questionnaire and performance analysis
- [x] Automatic model switch and answer style
- [x] Portuguese, English and Spanish
- [x] Renamed to Decky-Sage, with data migration
- [x] Multi-provider structure, keeping Gemini as the default
- [x] OpenRouter and Groq with automatic fallback
- [x] Automatic switching between providers when the quota runs out
- [x] One chat per game
- [x] Settings saved per game
- [x] FPS and 1% low from the MangoHud log in the performance analysis
- [x] Objective findings, suggested adjustments and ProtonDB summary

**Next**
- [ ] OpenAI-compatible providers, with free-tier options still to be confirmed
- [ ] Audio transcription for providers without audio input
- [ ] Publishing in the Decky store

**Ideas**
- [ ] Export the chat history

## Credits

by Havok027
