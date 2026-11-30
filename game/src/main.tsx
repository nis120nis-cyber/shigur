import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles/base.css';
import { Design } from './pages/Design';
import { Run } from './pages/Run';

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const on = () => setRoute(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  if (route === '#/design') return <Design />;
  if (route === '#/demo') return <Run demo />;
  return <Run />;
}

render(<App />, document.getElementById('app')!);
