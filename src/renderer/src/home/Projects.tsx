import { useState } from 'react';
import type { ProjectView } from '../../../shared/assistant';
import { fieldStyle } from '../settings/fields';
import { Button } from '../ui/button';
import { DeleteButton, Empty, IconButton, Panel, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

export function Projects() {
  const projects = useHome((state) => state.view?.projects);
  if (!projects) return null;
  return (
    <Panel
      title="Projects"
      action={
        <Button onClick={() => void attempt(link.request('project:add'))}>Add a project</Button>
      }
    >
      {projects.length === 0 ? (
        <Empty>
          Add a code project and approve its check commands, such as npm test. Link can run only
          those, asks before each run, and explains the errors.
        </Empty>
      ) : (
        <Rows>
          {projects.map((project) => (
            <Project key={project.id} project={project} />
          ))}
        </Rows>
      )}
    </Panel>
  );
}

function Project({ project }: { project: ProjectView }) {
  const [command, setCommand] = useState('');
  const approve = async (text: string) => {
    const saved = await attempt(
      link.request('project:approve', { projectId: project.id, command: text }),
    );
    if (saved) setCommand('');
  };
  return (
    <li className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">{project.name}</span>
          <span className="block truncate text-xs text-muted">{project.path}</span>
        </p>
        <DeleteButton
          label={`Remove ${project.name}`}
          onDelete={() => void attempt(link.request('project:remove', project.id))}
        />
      </div>
      {project.commands.map((item) => (
        <div key={item.id} className="flex items-center gap-2 text-sm">
          <code className="font-sans font-medium">{item.command}</code>
          {item.changed && (
            <>
              <span className="text-warn">Changed since you approved it</span>
              <Button onClick={() => void approve(item.command)}>Approve again</Button>
            </>
          )}
          <IconButton
            icon="close"
            label={`Stop allowing ${item.command}`}
            onClick={() =>
              void attempt(
                link.request('project:revoke', { projectId: project.id, commandId: item.id }),
              )
            }
          />
        </div>
      ))}
      <form
        className="flex max-w-md gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void approve(command);
        }}
      >
        <input
          aria-label={`Command for ${project.name}`}
          placeholder="npm test"
          list={`commands-${project.id}`}
          value={command}
          onChange={(event) => {
            setCommand(event.target.value);
          }}
          className={fieldStyle}
        />
        <datalist id={`commands-${project.id}`}>
          {project.suggestions.map((text) => (
            <option key={text} value={text} />
          ))}
        </datalist>
        <Button type="submit" className="h-10 shrink-0" disabled={!command.trim()}>
          Approve command
        </Button>
      </form>
    </li>
  );
}
