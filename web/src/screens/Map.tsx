import type { ScreenProps } from './types';
import { Climb } from './Climb';
import { Depart } from './Depart';

export function Map(props: ScreenProps) {
	return props.state.run ? <Climb {...props} run={props.state.run} /> : <Depart {...props} />;
}
