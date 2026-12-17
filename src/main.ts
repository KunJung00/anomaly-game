import './styles/main.css';
import { Application } from './app/Application';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Root element #app not found');
}

const app = new Application(root);
app.init().then(
  () => app.start(),
  (error: unknown) => {
    console.error('Failed to initialise application', error);
  },
);
