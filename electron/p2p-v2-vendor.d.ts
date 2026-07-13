declare module 'protomux' {
  type ProtomuxMessage = {
    send(value: string): void;
  };

  type ProtomuxChannel = {
    addMessage(options: { encoding: unknown; onmessage: (value: string) => void | Promise<void> }): ProtomuxMessage;
    open(handshake: string): void;
    close(): void;
  };

  type ProtomuxInstance = {
    createChannel(options: {
      protocol: string;
      handshake: unknown;
      onopen: (handshake: string) => void | Promise<void>;
    }): ProtomuxChannel | null;
  };

  const Protomux: {
    from(stream: unknown): ProtomuxInstance;
  };

  export default Protomux;
}

declare module 'compact-encoding' {
  export const string: unknown;
}
