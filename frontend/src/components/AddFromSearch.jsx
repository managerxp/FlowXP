import { Plus } from 'lucide-react';
import { useT } from '../i18n/useT.js';
import { Button } from './ui.jsx';

/* "Add “Amul butter” as a new item", under a search that did not find it. */
const AddFromSearch = ({ typed, onAdd }) => {
  const tr = useT();
  if (!typed) return null;
  return (
    <div className="mt-3 text-center">
      <Button type="button" variant="secondary" onClick={() => onAdd(typed)}><Plus aria-hidden="true" className="h-4 w-4" />{tr('Add “{{name}}” as a new item', { name: typed.name || typed.barcode })}</Button>
    </div>
  );
};

export default AddFromSearch;
