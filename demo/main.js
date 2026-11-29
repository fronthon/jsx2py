// A component's TSX, as one writes or pastes it, and its Python, written again
// as it changes, each in an editor that colours it, dark where the system is.
import { javascript } from '@codemirror/lang-javascript';
import { python as pythonLanguage } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, basicSetup } from 'codemirror';

import { convertSource } from '../src/jsx2py.js';

// TypeScript's libs and React's types, by which the translation tells what
// each value is, under the paths the program reads them by.
const read = (found, from, to) => Object.entries(found).map(([path, text]) => [path.replace(from, to), text]);
const files = [
    ...read(import.meta.glob('../node_modules/typescript/lib/lib.*.d.ts', { query: '?raw', import: 'default', eager: true }), '../node_modules/typescript/lib/', '/lib/'),
    ...read(
        import.meta.glob(['../node_modules/@types/react/*.d.ts', '../node_modules/@types/react/package.json', '../node_modules/csstype/index.d.ts', '../node_modules/csstype/package.json'], {
            query: '?raw',
            import: 'default',
            eager: true
        }),
        '../node_modules/',
        '/node_modules/'
    )
];

const EXAMPLES = {
    'A list to do': `import { useState } from "react"

export function TodoList({ title }: { title: string }) {
  const [items, setItems] = useState<string[]>([])
  const [draft, setDraft] = useState("")

  const add = () => {
    if (draft.trim() === "") return
    setItems([...items, draft.trim()])
    setDraft("")
  }

  return (
    <section>
      <h2>{title}</h2>
      <input value={draft} onChange={(event) => setDraft(event.target.value)} />
      <button onClick={add} disabled={!draft}>
        Add
      </button>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <p>{items.length} to do</p>
    </section>
  )
}
`,
    'A counter and its effect': `import { useEffect, useState } from "react"

export function Counter({ start = 0 }: { start?: number }) {
  const [count, setCount] = useState(start)

  useEffect(() => {
    document.title = \`Clicked \${count} times\`
  }, [count])

  return <button onClick={() => setCount(count + 1)}>Clicked {count} times</button>
}
`,
    'A class, which it leaves out': `import { Component } from "react"

export class Badge extends Component<{ label: string }> {
  render() {
    return <span>{this.props.label}</span>
  }
}
`
};

const example = document.getElementById('example');
const theme = matchMedia('(prefers-color-scheme: dark)').matches ? [oneDark] : [];
let waiting;

const source = new EditorView({
    parent: document.getElementById('tsx'),
    extensions: [
        basicSetup,
        javascript({ jsx: true, typescript: true }),
        ...theme,
        EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            clearTimeout(waiting);
            waiting = setTimeout(convert, 250);
        })
    ]
});
const python = new EditorView({
    parent: document.getElementById('python'),
    extensions: [basicSetup, pythonLanguage(), ...theme, EditorState.readOnly.of(true), EditorView.editable.of(false)]
});

const write = (view, text) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });

function convert() {
    const { python: written, error } = convertSource(source.state.doc.toString(), files);

    write(python, written ?? `left out: ${error}`);
    python.dom.parentElement.classList.toggle('left', written === undefined);
}

for (const name of Object.keys(EXAMPLES)) example.append(new Option(name, name));
example.addEventListener('change', () => write(source, EXAMPLES[example.value]));

write(source, EXAMPLES[example.value]);
convert();
