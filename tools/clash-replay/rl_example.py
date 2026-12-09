#!/usr/bin/env python3
"""Learn whether to deploy at tick 8 using two resident native environments."""

import argparse
import json
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command
from run_standalone import DOCUMENTS, FIXTURES, verified_bytes


FIXTURE = "th19-yeti9-local.json"
DECISIONS = (800, 2500, 3750)
REFERENCE_DEPLOYMENT = (4_000_053, 5_376, 11_520)


class VillageEnvironment:
    def __init__(self, session):
        self.session = session

    def _observation(self, sample):
        frame = sample["frame"]
        return frame["tick"], sum(row["hp"] for row in frame["buildings"] if row["hp"] is not None)

    def reset(self):
        self.session.reset()
        self.observation = self._observation(self.session.step_to(8))
        self.initial_health = max(1, self.observation[1])
        self.next_decision = iter(DECISIONS)
        return self.observation

    def step(self, action):
        target = next(self.next_decision)
        before = self.observation[1]
        sample = self.session.step_to(target, action)
        self.observation = self._observation(sample)
        terminated = sample["contextFinished"]
        truncated = target == sample["endTick"] and not terminated
        reward = (before - self.observation[1]) / self.initial_health
        if terminated or truncated:
            reward += sample["stars"] / 3
        return self.observation, reward, terminated, truncated, sample


def rollout(environment, deploy):
    environment.reset()
    _, total, terminated, truncated, sample = environment.step(REFERENCE_DEPLOYMENT if deploy else None)
    while not (terminated or truncated):
        _, reward, terminated, truncated, sample = environment.step(None)
        total += reward
    return total, sample["stars"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=8)
    parser.add_argument("--resident-runtime", type=Path, help="run a local Android rootfs.tar with Docker")
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("Choose at least one training round.")
    if args.resident_runtime and sys.platform != "linux":
        parser.error("--resident-runtime requires Linux.")
    command = linux_worker_command(archive=args.resident_runtime) if sys.platform == "linux" else None
    document = {**json.loads(verified_bytes(FIXTURES / FIXTURE, DOCUMENTS[FIXTURE])), "cmd": []}
    rng = random.Random(12)
    estimates, counts = [0.0, 0.0], [0, 0]
    with ReplayPool(2, worker_command=command) as pool, ThreadPoolExecutor(max_workers=2) as executor:
        with pool.session(document) as first, pool.session(document) as second:
            environments = [VillageEnvironment(first), VillageEnvironment(second)]
            for index in range(args.rounds):
                actions = [0, 1] if index == 0 else [
                    rng.randrange(2) if rng.random() < 0.25 else max(range(2), key=estimates.__getitem__)
                    for _ in environments
                ]
                results = list(executor.map(rollout, environments, actions))
                for action, (reward, _) in zip(actions, results, strict=True):
                    counts[action] += 1
                    estimates[action] += (reward - estimates[action]) / counts[action]
            best = max(range(2), key=estimates.__getitem__)
            reward, stars = rollout(environments[0], best)
    print(json.dumps({"learnedAction": ["wait", "deploy"][best], "actionValues": estimates,
                      "episodes": counts, "evaluationReward": reward, "evaluationStars": stars}))


if __name__ == "__main__":
    main()
