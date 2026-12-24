import { start } from '../shared/start';
import type { DocId } from './content';
import { Docs } from './Docs';

start(<Docs id={document.documentElement.dataset.page as DocId} />);
