import { useState } from 'react';
import { battleLog, fileName, saveFile } from '../app/log';
import { useSettings } from '../app/settings';
import { useT } from '../i18n';
import { Button } from './Button';
import { Mark } from './Mark';

// The battle log as a file, for the one who asked for it to be kept. Nobody
// else ever sees this.
export function TakeLog({ all, className }: { all?: boolean; className?: string }) {
	const t = useT();
	const on = useSettings((own) => own.log);
	const [taken, setTaken] = useState(false);
	if (!on || !battleLog.any) return null;
	return (
		<Button
			tone={taken ? 'white' : 'cold'}
			className={className}
			aria-label={t(taken ? 'ui.log.taken' : 'ui.log.take')}
			icon={<Mark name={taken ? 'check' : 'save'} />}
			onClick={() => {
				saveFile(fileName(), battleLog.text(all));
				setTaken(true);
			}}
		>
			<span role="status">{t(taken ? 'ui.log.taken' : 'ui.log.take')}</span>
		</Button>
	);
}
