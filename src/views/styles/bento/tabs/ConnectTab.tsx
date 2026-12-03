import { Icon } from '../icons';
import { useRadios } from '../radios';
import type { CssVars } from '../types';
import { Hd, Switch } from '../ui';

function SignalBars({ level }: { level: number }) {
  return (
    <span className="bars-s" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => {
        const style: CssVars = { height: i * 3, opacity: i <= level ? 1 : 0.25 };
        return <i key={i} style={style} />;
      })}
    </span>
  );
}

export function ConnectTab() {
  const radios = useRadios();
  const { wifi, bt } = radios;
  const wifiHue: CssVars = { '--h': 190 };
  const btHue: CssVars = { '--h': 250 };
  const signalLevel = Math.max(1, Math.min(4, Math.ceil(((wifi?.signal ?? 0) / 100) * 4)));
  const saved = (wifi?.profiles ?? []).filter((p) => p !== wifi?.ssid);

  return (
    <div className="cn">
      <div className="card" style={wifiHue}>
        <Hd
          icon="wifi"
          label="Wi-Fi"
          sp={
            <Switch
              label="Wi-Fi"
              on={wifi?.enabled === true}
              onChange={(next) => void radios.setWifi(next)}
            />
          }
        />
        {wifi === null ? <div className="ls-empty">Reading Wi-Fi state…</div> : null}
        {wifi && !wifi.enabled ? <div className="ls-empty">Wi-Fi is turned off.</div> : null}
        {wifi?.enabled && wifi.connected && wifi.ssid ? (
          <div className="dev">
            <span className="ic">
              <Icon name="wifi" />
            </span>
            <div>
              <b>{wifi.ssid}</b>
              <small>
                Connected{wifi.band ? ` · ${wifi.band}` : ''}
                {wifi.signal ? ` · ${Math.round(wifi.signal)}%` : ''}
              </small>
            </div>
            <SignalBars level={signalLevel} />
            <button
              type="button"
              className="chip ac"
              title="Disconnect"
              onClick={() => void radios.leaveWifi()}
            >
              Disconnect
            </button>
          </div>
        ) : null}
        {wifi?.enabled
          ? saved.map((ssid) => (
              <div key={ssid} className="dev">
                <span className="ic">
                  <Icon name="wifi" />
                </span>
                <div>
                  <b>{ssid}</b>
                  <small>Saved network</small>
                </div>
                <button
                  type="button"
                  className="chip"
                  title={`Connect to ${ssid}`}
                  onClick={() => void radios.joinWifi(ssid)}
                >
                  Connect
                </button>
              </div>
            ))
          : null}
      </div>
      <div className="card" style={btHue}>
        <Hd
          icon="bluetooth"
          label="Bluetooth"
          sp={
            <Switch
              label="Bluetooth"
              on={bt?.enabled === true}
              onChange={(next) => void radios.setBt(next)}
            />
          }
        />
        {bt === null ? <div className="ls-empty">Reading Bluetooth state…</div> : null}
        {bt && !bt.enabled ? <div className="ls-empty">Bluetooth is turned off.</div> : null}
        {bt?.enabled && bt.devices.length === 0 ? (
          <div className="ls-empty">No paired devices.</div>
        ) : null}
        {bt?.enabled
          ? bt.devices.map((device) => (
              <div key={device.id} className="dev">
                <span className="ic">
                  <Icon name={device.is_audio ? 'headphones' : 'command'} />
                </span>
                <div>
                  <b>{device.name}</b>
                  <small>{device.is_audio ? 'Audio device' : 'Device'}</small>
                </div>
                <button
                  type="button"
                  className={device.connected ? 'chip ac' : 'chip'}
                  title={device.connected ? 'Disconnect' : 'Connect'}
                  onClick={() => void radios.toggleDevice(device)}
                >
                  {device.connected ? 'Connected' : 'Paired'}
                </button>
              </div>
            ))
          : null}
      </div>
    </div>
  );
}
