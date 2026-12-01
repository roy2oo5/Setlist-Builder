// Appearance switch for the console: System, Light or Dark. In the desktop
// sidebar (icons only, on leather) and in the phone More sheet (with labels).
import React, { useId } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useConsoleThemeChoice } from '../hooks/useConsoleTheme';
import { setThemeChoice } from '../utils/consoleTheme';

const OPTIONS = [
  { id: 'system', label: 'System', Icon: Monitor },
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
];

/**
 * Native radio buttons, so arrow keys move between the three options.
 * @param {{ variant: 'sidebar' | 'sheet' }} props
 */
export function ThemeSwitch({ variant }) {
  const choice = useConsoleThemeChoice();
  // The sidebar and the sheet can both be in the page: each group needs its own name.
  const name = useId();
  const showLabels = variant === 'sheet';
  return (
    <fieldset className={`theme-switch theme-switch--${variant}`}>
      <legend className="theme-switch__legend">Appearance</legend>
      <div className="theme-switch__track">
        {OPTIONS.map(({ id, label, Icon }) => (
          <label className="theme-switch__option" key={id} title={showLabels ? undefined : label}>
            <input checked={choice === id} name={name} onChange={() => setThemeChoice(id)} type="radio" value={id} />
            <span>
              <Icon aria-hidden="true" size={showLabels ? 16 : 15} strokeWidth={2} />
              {showLabels ? label : <span className="visually-hidden">{label}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
