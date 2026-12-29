import type { Preview } from '@storybook/react-vite';
import '../src/style.css';
import './preview.css';

export default {
  globalTypes: { effects: { description: 'How much may move', toolbar: { title: 'Effects', items: ['full', 'light', 'off'], dynamicTitle: true } } },
  initialGlobals: { effects: 'full', viewport: { value: 'phone' } },
  parameters: { layout: 'fullscreen', viewport: { options: { phone: { name: 'Phone 390 x 844', styles: { width: '390px', height: '844px' } }, small: { name: 'Small phone 360 x 640', styles: { width: '360px', height: '640px' } } } } },
  decorators: [(Story, { globals }) => { document.documentElement.dataset['effects'] = String(globals['effects']); return <Story />; }],
} satisfies Preview;
