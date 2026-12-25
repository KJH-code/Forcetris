import '@fontsource/black-han-sans';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/deep.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const root = createRoot(document.getElementById('root') as HTMLElement);

// The labs: one page per part, for building and photographing it on its own.
// ?lab=stage, ?lab=foes, ?lab=screens. Loaded on demand, so the game never
// pays for them.
const lab = new URLSearchParams(location.search).get('lab');
const labs = import.meta.glob<{ default: React.ComponentType }>('./labs/*.tsx');
const open = lab ? labs[`./labs/${lab}.tsx`] : undefined;
if (open) {
	open().then(({ default: Lab }) => root.render(<Lab />));
} else {
	root.render(<App />);
}
