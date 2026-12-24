// The page scripts/build-look.mjs folds into a single file.
import '../styles/tokens.css';
import '../styles/base.css';
import { createRoot } from 'react-dom/client';
import LookPage from './LookPage';

createRoot(document.getElementById('root') as HTMLElement).render(<LookPage />);
