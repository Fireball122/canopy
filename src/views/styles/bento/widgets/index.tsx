import type { ReactNode } from 'react';
import type { WidgetId } from '../types';
import { LaunchWidget, TogglesWidget } from './actions';
import { FpsWidget } from './fps';
import { ClipWidget, DiscordWidget, TodoWidget } from './lists';
import { MediaWidget } from './media';
import { MixerWidget } from './mixer';
import { NetWidget, StatWidget } from './system';
import { CalendarWidget, ClockWidget, TimerWidget, WeatherWidget } from './time';

export function renderWidget(id: WidgetId): ReactNode {
  switch (id) {
    case 'media':
      return <MediaWidget />;
    case 'mixer':
      return <MixerWidget />;
    case 'cpu':
    case 'gpu':
    case 'ram':
    case 'gputemp':
      return <StatWidget id={id} />;
    case 'fps':
      return <FpsWidget />;
    case 'net':
      return <NetWidget />;
    case 'calendar':
      return <CalendarWidget />;
    case 'weather':
      return <WeatherWidget />;
    case 'toggles':
      return <TogglesWidget />;
    case 'launch':
      return <LaunchWidget />;
    case 'todo':
      return <TodoWidget />;
    case 'clip':
      return <ClipWidget />;
    case 'timer':
      return <TimerWidget />;
    case 'clock':
      return <ClockWidget />;
    case 'discord':
      return <DiscordWidget />;
  }
}
