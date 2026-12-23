import { useState } from 'react';
import type { SettingsView } from '../../../shared/ipc';
import { Choices, ClockField, CommitInput, Field, fieldStyle, Section, Toggle } from './fields';
import { HotkeyField } from './HotkeyField';
import { KeyForm } from './KeyForm';
import { Permissions, usePermissions } from './Permissions';
import { SpeechModel } from './SpeechModel';
import { save, useSettings } from './store';

const SECTIONS = ['OpenAI', 'Safety', 'Planning', 'Voice', 'Shortcuts', 'Appearance'] as const;
type SectionName = (typeof SECTIONS)[number];

export function SettingsPage({ view }: { view: SettingsView }) {
  const problem = useSettings((state) => state.problem);
  const [section, setSection] = useState<SectionName>('OpenAI');
  return (
    <div>
      <div role="group" aria-label="Settings sections" className="mb-8 flex flex-wrap gap-1">
        {SECTIONS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === section}
            onClick={() => {
              setSection(name);
            }}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition duration-150 ${name === section ? 'bg-raised text-text' : 'text-muted hover:text-text'}`}
          >
            {name}
          </button>
        ))}
      </div>
      <Body section={section} view={view} />
      {problem && (
        <p role="alert" className="mt-6 text-sm text-danger">
          {problem}
        </p>
      )}
      <p className="mt-10 text-xs text-muted">Version {view.appVersion}</p>
    </div>
  );
}

function Body({ section, view }: { section: SectionName; view: SettingsView }) {
  const { settings } = view;
  const permissions = usePermissions();
  switch (section) {
    case 'OpenAI':
      return (
        <Section title="OpenAI" intro="Link uses your own key, and OpenAI bills you directly.">
          <KeyForm hasKey={view.hasKey} />
          <Field label="Model" hint="It must accept images and support function calling.">
            {(id) => (
              <CommitInput
                id={id}
                value={settings.model}
                onCommit={(model) => void save({ model })}
              />
            )}
          </Field>
          <Field label="Step limit" hint="Link stops a task after this many steps.">
            {(id) => (
              <CommitInput
                id={id}
                type="number"
                min={1}
                max={100}
                value={String(settings.stepLimit)}
                onCommit={(value) => void save({ stepLimit: Number(value) })}
              />
            )}
          </Field>
          <Field
            label="Token budget"
            hint="Link stops a task before starting another step once it has used this many tokens."
          >
            {(id) => (
              <CommitInput
                id={id}
                type="number"
                min={5000}
                max={5000000}
                step={5000}
                value={String(settings.tokenBudget)}
                onCommit={(value) => void save({ tokenBudget: Number(value) })}
              />
            )}
          </Field>
          <Field
            label="Daily spending cap, in US dollars"
            hint="Link checks this estimate before every paid request. The last one can go slightly over."
          >
            {(id) => (
              <CommitInput
                id={id}
                type="number"
                min={0}
                max={1000}
                step={0.5}
                value={String(settings.dailyCapUsd)}
                onCommit={(value) => void save({ dailyCapUsd: Number(value) })}
              />
            )}
          </Field>
          <Field label="Monthly spending cap, in US dollars">
            {(id) => (
              <CommitInput
                id={id}
                type="number"
                min={0}
                max={10000}
                step={1}
                value={String(settings.monthlyCapUsd)}
                onCommit={(value) => void save({ monthlyCapUsd: Number(value) })}
              />
            )}
          </Field>
        </Section>
      );
    case 'Safety':
      return (
        <Section title="Safety">
          <Choices
            legend="When Link asks first"
            value={settings.mode}
            onChange={(mode) => void save({ mode })}
            options={[
              {
                value: 'approve_all',
                label: 'Approve every action',
                hint: 'Recommended. Simple commands you give directly, such as "scroll down", run at once.',
              },
              {
                value: 'approve_risky',
                label: 'Approve risky actions',
                hint: 'Link still asks before anything risky or unclear, and always before sending, deleting or paying.',
              },
              {
                value: 'guide_only',
                label: 'Guide only',
                hint: 'Link points and explains. It never clicks or types.',
              },
            ]}
          />
          <Field
            label="Blocked apps"
            hint="One name per line. Link will not look at these or act in them. Password managers and banking are always blocked."
          >
            {(id) => (
              <textarea
                id={id}
                rows={4}
                defaultValue={settings.blockedApps.join('\n')}
                onBlur={(event) =>
                  void save({
                    blockedApps: event.target.value
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean),
                  })
                }
                className={`${fieldStyle} h-auto py-2`}
              />
            )}
          </Field>
          {permissions && Object.values(permissions).some((state) => state !== 'not_required') && (
            <Permissions states={permissions} />
          )}
        </Section>
      );
    case 'Planning':
      return (
        <Section
          title="Planning"
          intro="Link prepares these on your computer, without AI and without changing anything."
        >
          <ClockField
            label="Morning brief"
            hint="Events, tasks and reminders for the day."
            value={settings.morningBrief}
            usual="08:30"
            onChange={(morningBrief) => void save({ morningBrief })}
          />
          <ClockField
            label="End-of-day recap"
            hint="What you finished and what is still open."
            value={settings.eveningRecap}
            usual="18:00"
            onChange={(eveningRecap) => void save({ eveningRecap })}
          />
          <Toggle
            label="Start Link when I sign in"
            hint="Reminders and timers need Link to be running. Missed ones appear the next time it starts."
            checked={settings.startAtLogin}
            onChange={(startAtLogin) => void save({ startAtLogin })}
          />
        </Section>
      );
    case 'Voice':
      return (
        <Section
          title="Voice"
          intro="Hold the microphone button, or hold the talk shortcut, and let go when you finish."
        >
          <Choices
            legend="Turn speech into text"
            value={settings.speechEngine}
            onChange={(speechEngine) => void save({ speechEngine })}
            options={[
              {
                value: 'local',
                label: 'On this computer',
                hint: 'Private and free. English only.',
              },
              {
                value: 'openai',
                label: 'With OpenAI',
                hint: 'Sends your recording to OpenAI and uses your key.',
              },
            ]}
          />
          <SpeechModel speech={view.speech} />
          <Choices
            legend="Read answers aloud"
            value={settings.spokenReplies}
            onChange={(spokenReplies) => void save({ spokenReplies })}
            options={[
              {
                value: 'voice',
                label: 'When I speak',
                hint: 'Uses a voice on this computer. Talk, type or press Esc to stop it.',
              },
              { value: 'always', label: 'Always' },
              { value: 'off', label: 'Never' },
            ]}
          />
          <Field label="Speaking speed" hint="1 is normal.">
            {(id) => (
              <CommitInput
                id={id}
                type="number"
                min={0.5}
                max={2}
                step={0.1}
                value={String(settings.speechRate)}
                onCommit={(value) => void save({ speechRate: Number(value) })}
              />
            )}
          </Field>
        </Section>
      );
    case 'Shortcuts':
      return (
        <Section title="Shortcuts">
          <Field label="Open Link">
            {(id) => (
              <HotkeyField
                id={id}
                value={view.hotkey}
                onChange={(hotkey) => void save({ hotkey })}
              />
            )}
          </Field>
          <Field label="Hold to talk">
            {(id) => (
              <HotkeyField
                id={id}
                value={view.voiceHotkey}
                onChange={(voiceHotkey) => void save({ voiceHotkey })}
              />
            )}
          </Field>
          {view.hotkeyProblem && (
            <p role="alert" className="text-sm text-danger">
              {view.hotkeyProblem}
            </p>
          )}
          <p className="text-sm text-muted">Esc stops a task. Esc twice also closes Link.</p>
        </Section>
      );
    case 'Appearance':
      return (
        <Section title="Appearance">
          <Choices
            legend="Theme"
            value={settings.theme}
            onChange={(theme) => void save({ theme })}
            options={[
              { value: 'system', label: 'Match the system' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Section>
      );
  }
}
