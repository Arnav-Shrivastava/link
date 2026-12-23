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

## 007: A direct, safe command counts as its own approval

2026-12-23. In the default mode the model's actions all need approval. When the user types or says "scroll down", they have already named the exact action, so Link runs it if the judge rates it safe. Anything unclear or critical still shows a card, including "press enter".

## 008: The helper latches after an interruption

2026-12-23. Hooks in the helper catch Esc and mouse movement, and the helper then refuses input until it is armed again. A stop therefore cannot lose a race with an action already on its way.

## 009: Mouse movement pauses only while Link may act on its own

2026-12-23. The user needs the mouse to click Approve, so it does not pause a task that is waiting for them or, in the approve-everything mode, one that is only thinking.

## 010: Moonshine Tiny through sherpa-onnx

2026-12-23. MIT licensed, 44 MB, and about 20 ms for a short command here. Files are pinned to a revision and checked by SHA-256.

## 011: CI runners are administrators, so window tests are skipped there

2026-12-23. GitHub's Windows runners run elevated and Link refuses elevated windows. The tests do not get a bypass: on an elevated machine they check the refusal instead, and the window tests run on a normal PC.

## 012: "Approve risky actions" trusts names that apps give their buttons

2026-12-23. The judge reads the live name and role of an item, never the model's explanation. A hostile page can still call a dangerous link "Read more". That is why approving every action is the default, and why the README says so.

## 013: Installers are not signed with a certificate

2026-12-23. There is no certificate yet. The Mac app has an ad-hoc signature, because Apple silicon does not run code without one. SmartScreen, Gatekeeper and some antivirus tools will object, and the README says so.
