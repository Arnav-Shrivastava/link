# Decisions

## 001: A strict function tool instead of the built-in computer tool

2026-12-23. OpenAI's `computer` tool returns coordinates and can batch actions. Link needs element IDs, guide actions, and one action per step so each can be checked and approved. A strict function tool gives us that on the same Responses API.

## 002: One native helper process per OS, JSON lines over stdio

2026-12-23. Keeps native code out of Electron, lets the helper be tested alone, and gives both platforms one protocol. The helper repeats the critical refusals itself.

## 003: Physical pixels everywhere

2026-12-23. Mixed-DPI monitors make logical coordinates ambiguous. Only the overlay converts, at the last moment.

## 004: The core safety gate ships with the first real action

2026-12-23. Link can first act in milestone 2, so the gate, Esc, mouse pause and refusals land there rather than waiting for milestone 5.

## 005: TypeScript 6.0 rather than 7

2026-12-23. The current typescript-eslint supports TypeScript below 6.1, and type-aware linting matters more here than the newest compiler.

## 006: Playwright only launches our own app

2026-12-23. `playwright-core` drives the smoke test and screenshots. It is a development dependency and no browser is downloaded.
