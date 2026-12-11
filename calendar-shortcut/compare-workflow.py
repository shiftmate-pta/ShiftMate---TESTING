"""Fail if an Apple signer changed any executable workflow data."""
import re


def compare_workflow(expected, actual):
    expected, actual = dict(expected), dict(actual)
    for metadata in (expected, actual):
        version = metadata.pop("WFWorkflowClientVersion")
        if not isinstance(version, str) or not re.fullmatch(r"\d+(?:\.\d+)*", version):
            raise ValueError("Invalid Shortcuts client version")
        for key, default in {
            "WFQuickActionSurfaces": [],
            "WFWorkflowOutputContentItemClasses": [],
            "WFWorkflowHasOutputFallback": False,
        }.items():
            if metadata.pop(key, default) != default:
                raise ValueError(f"Unexpected signing metadata: {key}")
    name = expected.pop("WFWorkflowName")
    if actual.pop("WFWorkflowName", name) != name:
        raise ValueError("Signer changed the workflow name")
    if actual != expected:
        raise ValueError("Signed workflow differs from the reviewed workflow")
