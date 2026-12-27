import { InputState } from '../core/types';

export interface VehicleControlCommands {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export class VehicleController {
  public computeCommands(input: InputState): VehicleControlCommands {
    let throttle = input.forward ? 1 : 0;
    let brake = input.backward ? 1 : 0;
    let steer = 0;

    if (input.left) steer += 1;
    if (input.right) steer -= 1;

    // Support analog mobile touch joystick
    if (Math.abs(input.joystickX) > 0.08) {
      steer = -input.joystickX;
    }
    if (input.joystickY > 0.15) {
      throttle = Math.max(throttle, input.joystickY);
    } else if (input.joystickY < -0.15) {
      brake = Math.max(brake, -input.joystickY);
    }

    return {
      throttle,
      brake,
      steer,
      handbrake: input.handbrake,
    };
  }
}
