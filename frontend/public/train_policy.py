"""Train a CleaningRobots-v0 policy and export only its inference weights."""
import argparse
import io
import json
from pathlib import Path
from zipfile import ZipFile

import gymnasium as gym
import torch
from cleaning_robots_gym import ENV_ID
from cleaning_robots_gym.utils.config import load_viewer_config
from stable_baselines3 import A2C, DQN, PPO
from stable_baselines3.common.callbacks import EvalCallback
from stable_baselines3.common.monitor import Monitor
from sb3_contrib import TRPO


def export(checkpoint, algorithm, config, output):
    if algorithm == "SAC":
        weights = torch.load(checkpoint, map_location="cpu", weights_only=True)["actor"]
        names = ["0", "2", "4"]
    else:
        with ZipFile(checkpoint) as archive:
            weights = torch.load(io.BytesIO(archive.read("policy.pth")), map_location="cpu", weights_only=True)
        names = ["q_net.q_net." + key for key in ("0", "2", "4")] if algorithm == "DQN" else [
            "mlp_extractor.policy_net.0", "mlp_extractor.policy_net.2", "action_net"]
    layers = []
    for name, shape in zip(names, [(128, 14), (128, 128), (7, 128)]):
        weight, bias = weights[name + ".weight"], weights[name + ".bias"]
        if tuple(weight.shape) != shape or tuple(bias.shape) != (shape[0],):
            raise ValueError("Expected a 14 → 128 → 128 → 7 policy with Tanh hidden layers.")
        layers.append({"weight": weight.tolist(), "bias": bias.tolist()})
    policy = {"format": "cleaning-robots-v0-tanh", "algorithm": algorithm,
              "grid_size": config["grid_size"], "capacity": config["capacity"],
              "layers": layers}
    output.write_text(json.dumps(policy, allow_nan=False, separators=(",", ":")), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("config", type=Path)
    parser.add_argument("--algo", choices=["PPO", "TRPO", "A2C", "DQN", "SAC"], default="PPO")
    parser.add_argument("--steps", type=int, default=100_000)
    parser.add_argument("--checkpoint", type=Path, help="Export an existing compatible checkpoint instead of training")
    parser.add_argument("--output", type=Path, default=Path("best_model.json"))
    args = parser.parse_args()
    config, seed = load_viewer_config(args.config)
    env = gym.make(ENV_ID, config=config)
    task = env.unwrapped.config
    if (tuple(task.local_view_size) != (3, 3) or task.dmax != 3 or len(env.unwrapped.docks) != 1
            or task.dock_levels != min(3, max(env.unwrapped.rows, env.unwrapped.cols) - 1)):
        parser.error("Use one dock, a 3×3 observation window, dmax=3 and default dock levels.")
    metadata = {"grid_size": [env.unwrapped.rows, env.unwrapped.cols], "capacity": task.capacity}
    checkpoint = args.checkpoint
    if checkpoint is None:
        if args.algo == "SAC":
            parser.error("For discrete SAC, supply the project's .pt checkpoint with --checkpoint.")
        if args.steps < 1:
            parser.error("--steps must be positive.")
        torch.set_num_threads(1)
        evaluation = Monitor(gym.make(ENV_ID, config=config))
        evaluation.reset(seed=seed + 1)
        folder = Path("checkpoints") / args.algo
        model = {"PPO": PPO, "TRPO": TRPO, "A2C": A2C, "DQN": DQN}[args.algo](
            "MlpPolicy", env, device="cpu", seed=seed, verbose=1,
            policy_kwargs={"net_arch": [128, 128], "activation_fn": torch.nn.Tanh})
        callback = EvalCallback(evaluation, best_model_save_path=str(folder), n_eval_episodes=5,
                                eval_freq=min(5000, args.steps), deterministic=True)
        model.learn(total_timesteps=args.steps, callback=callback)
        evaluation.close()
        checkpoint = folder / "best_model.zip"
    export(checkpoint, args.algo, metadata, args.output)
    env.close()
    print(f"Import {args.output} in Custom Env.")


if __name__ == "__main__":
    main()
