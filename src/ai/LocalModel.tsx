import { useEffect, useState } from 'react'
import { fieldClass } from '../fylgja/ui/controls.tsx'
import { ask } from './client.ts'

const KEY = 'urdr.sort.model'

/** The models on this computer, and the one the user has chosen of them. */
export function useLocalModel() {
  const [models, setModels] = useState<string[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [chosen, setChosen] = useState(() => localStorage.getItem(KEY) ?? '')
  useEffect(() => {
    ask<string[]>('/ai/models').then(setModels, (e: unknown) =>
      setProblem(e instanceof Error ? e.message : String(e)),
    )
  }, [])
  return {
    models: models ?? [],
    model: models?.includes(chosen) ? chosen : (models?.[0] ?? ''),
    problem: problem ?? (models?.length === 0 ? 'Ollama has no models yet.' : null),
    choose: (model: string) => {
      setChosen(model)
      localStorage.setItem(KEY, model)
    },
  }
}
type LocalModel = ReturnType<typeof useLocalModel>

export function ModelProblem({ local }: { local: LocalModel }) {
  return local.problem ? (
    <p role="alert" className="mt-4 rounded-md border border-[var(--border)] p-3 text-sm">
      {local.problem} This needs Ollama, with a model such as qwen3:14b.
    </p>
  ) : null
}

/** Shown only when there's a choice. */
export function ModelPicker({ local, disabled }: { local: LocalModel; disabled: boolean }) {
  return local.models.length > 1 ? (
    <label className="grid gap-1">
      Model
      <select
        value={local.model}
        disabled={disabled}
        onChange={(e) => local.choose(e.target.value)}
        className={fieldClass}
      >
        {local.models.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
    </label>
  ) : null
}
