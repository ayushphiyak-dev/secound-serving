"""A small supervised nearest-neighbour classifier for local food donations."""
import csv
import math
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parent / "model_data"
REVIEW = "Review"


def examples(filename):
    with (DATA / filename).open(encoding="utf-8") as source:
        return list(csv.reader(source, delimiter="\t"))


def features(text):
    counts = Counter()
    for token in re.findall(r"[^\W\d_]+", text.casefold()):
        counts[token] += 2
        padded = "^" + token + "$"
        for size in (3, 4):
            counts.update("~" + padded[i:i + size] for i in range(len(padded) - size + 1))
    return counts


class FoodClassifier:
    def __init__(self, training):
        items = [(label, phrase, features(phrase)) for label, phrase in training]
        frequency = Counter(term for _, _, counts in items for term in counts)
        self.idf = {term: 1 + math.log((1 + len(items)) / (1 + n)) for term, n in frequency.items()}
        self.neighbours = [(label, phrase, self.vector(counts)) for label, phrase, counts in items]

    def vector(self, counts):
        weighted = {term: math.log1p(count) * self.idf[term]
                    for term, count in counts.items() if term in self.idf}
        norm = math.sqrt(sum(weight * weight for weight in weighted.values()))
        return {term: weight / norm for term, weight in weighted.items()}

    def predict(self, text):
        query = self.vector(features(text))
        by_label = {}
        for label, phrase, vector in self.neighbours:
            similarity = sum(query.get(term, 0) * weight for term, weight in vector.items())
            by_label.setdefault(label, []).append((similarity, phrase))
        ranked = []
        for label, matches in by_label.items():
            matches.sort(reverse=True)
            first, second = matches[:2]
            ranked.append((0.8 * first[0] + 0.2 * second[0], label, first[1]))
        ranked.sort(reverse=True)
        best, label, example = ranked[0]
        if best < 0.30 or best - ranked[1][0] < 0.09:
            return {"label": REVIEW}
        return {"label": label, "example": example}


@lru_cache(maxsize=1)
def local_model():
    return FoodClassifier(examples("training.tsv"))


def evaluate():
    model = local_model()
    rows = examples("evaluation.tsv")
    outcomes = [(expected, model.predict(text)["label"], text) for expected, text in rows]
    for label in sorted({expected for expected, _, _ in outcomes}):
        group = [(actual, text) for expected, actual, text in outcomes if expected == label]
        correct = sum(actual == label for actual, _ in group)
        print(f"{label:16} {correct}/{len(group)}")
        for actual, text in group:
            if actual != label:
                print(f"  Predicted {actual!r} for {text!r}")
    correct = sum(expected == actual for expected, actual, _ in outcomes)
    print(f"Total            {correct}/{len(rows)} on authored evaluation messages")


if __name__ == "__main__":
    evaluate()
