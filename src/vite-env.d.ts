/// <reference types="vite/client" />

import 'react';

type AstroCustomElementProps = React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
    Record<string, unknown>;

declare module 'react' {
    namespace JSX {
        interface IntrinsicElements {
            'rux-button': AstroCustomElementProps;
            'rux-input': AstroCustomElementProps;
            'rux-textarea': AstroCustomElementProps;
            'rux-select': AstroCustomElementProps;
            'rux-option': AstroCustomElementProps;
            'rux-status': AstroCustomElementProps;
            'rux-notification': AstroCustomElementProps;
            'rux-tabs': AstroCustomElementProps;
            'rux-tab': AstroCustomElementProps;
            'rux-icon': AstroCustomElementProps;
            'rux-global-status-bar': AstroCustomElementProps;
            'rux-card': AstroCustomElementProps;
            'rux-modal': AstroCustomElementProps;
            'rux-checkbox': AstroCustomElementProps;
            'rux-switch': AstroCustomElementProps;
            'rux-slider': AstroCustomElementProps;
            'rux-progress': AstroCustomElementProps;
        }
    }
}

declare module 'react/jsx-runtime' {
    namespace JSX {
        interface IntrinsicElements {
            'rux-button': AstroCustomElementProps;
            'rux-input': AstroCustomElementProps;
            'rux-textarea': AstroCustomElementProps;
            'rux-select': AstroCustomElementProps;
            'rux-option': AstroCustomElementProps;
            'rux-status': AstroCustomElementProps;
            'rux-notification': AstroCustomElementProps;
            'rux-tabs': AstroCustomElementProps;
            'rux-tab': AstroCustomElementProps;
            'rux-icon': AstroCustomElementProps;
            'rux-global-status-bar': AstroCustomElementProps;
            'rux-card': AstroCustomElementProps;
            'rux-modal': AstroCustomElementProps;
            'rux-checkbox': AstroCustomElementProps;
            'rux-switch': AstroCustomElementProps;
            'rux-slider': AstroCustomElementProps;
            'rux-progress': AstroCustomElementProps;
        }
    }
}

declare module 'react/jsx-dev-runtime' {
    namespace JSX {
        interface IntrinsicElements {
            'rux-button': AstroCustomElementProps;
            'rux-input': AstroCustomElementProps;
            'rux-textarea': AstroCustomElementProps;
            'rux-select': AstroCustomElementProps;
            'rux-option': AstroCustomElementProps;
            'rux-status': AstroCustomElementProps;
            'rux-notification': AstroCustomElementProps;
            'rux-tabs': AstroCustomElementProps;
            'rux-tab': AstroCustomElementProps;
            'rux-icon': AstroCustomElementProps;
            'rux-global-status-bar': AstroCustomElementProps;
            'rux-card': AstroCustomElementProps;
            'rux-modal': AstroCustomElementProps;
            'rux-checkbox': AstroCustomElementProps;
            'rux-switch': AstroCustomElementProps;
            'rux-slider': AstroCustomElementProps;
            'rux-progress': AstroCustomElementProps;
        }
    }
}

export {};
