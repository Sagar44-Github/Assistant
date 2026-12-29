import { Button, Page } from '@app/ui';
import { Component, type ReactNode } from 'react';
import { go } from './device.ts';

/** Catches what breaks while a page is drawn. Around one page, the rest of the app goes on (04, section 6.2). */
export class Net extends Component<{ children: ReactNode; page?: boolean }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    if (!this.state.broken) return this.props.children;
    return <Page look="bare" head={<><h1>Something broke</h1><p className="small">Nothing was changed, and your data is safe.</p></>}><div className="actions">
      <Button look="main" onClick={() => (this.props.page ? this.setState({ broken: false }) : location.reload())}>Try again</Button>
      {this.props.page && <Button onClick={() => go('/today')}>To Today</Button>}
    </div></Page>;
  }
}
