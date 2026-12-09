import hashlib
import json
import re
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def canonical_hash(value: object) -> str:
    return hashlib.sha256(
        json.dumps(
            value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
    ).hexdigest()


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Speaker(StrictModel):
    key: Literal["HOST", "GUEST"]
    name: str = Field(min_length=1, max_length=60)
    persona: str = Field(min_length=1, max_length=300)
    voice_id: str | None = Field(default=None, max_length=100)


class ProjectInput(StrictModel):
    title: str = Field(min_length=1, max_length=150)
    topic: str = Field(min_length=3, max_length=500)
    audience: str = Field(default="General audience", min_length=1, max_length=150)
    tone: str = Field(default="Conversational", min_length=1, max_length=100)
    duration_target_s: int = Field(default=180, ge=60, le=1800)
    language: Literal["en"] = "en"
    speakers: list[Speaker] = Field(
        default_factory=lambda: [
            Speaker(key="HOST", name="Alex", persona="Curious interviewer"),
            Speaker(key="GUEST", name="Morgan", persona="Practical expert"),
        ],
        min_length=2,
        max_length=2,
    )

    @model_validator(mode="after")
    def check_speakers(self) -> "ProjectInput":
        if {speaker.key for speaker in self.speakers} != {
            "HOST",
            "GUEST",
        } or self.speakers[0].name.casefold() == self.speakers[1].name.casefold():
            raise ValueError("Provide distinct HOST and GUEST speakers")
        return self


class Turn(StrictModel):
    position: int = Field(ge=0, le=500)
    speaker: Literal["HOST", "GUEST"]
    text: str = Field(min_length=3, max_length=1500)
    section: int = Field(default=0, ge=0, le=50)

    @field_validator("text")
    @classmethod
    def speakable(cls, value: str) -> str:
        if re.search(
            r"<[^>]+>|\[(?:music|sound|applause)[^]]*\]", value, flags=re.IGNORECASE
        ):
            raise ValueError("HTML and stage directions are not speakable")
        return value


class Dialogue(StrictModel):
    schema_version: Literal["1.0"] = "1.0"
    title: str = Field(min_length=1, max_length=150)
    outline: list[str] = Field(min_length=1, max_length=12)
    turns: list[Turn] = Field(min_length=2, max_length=500)

    @model_validator(mode="after")
    def ordered(self) -> "Dialogue":
        if [turn.position for turn in self.turns] != list(range(len(self.turns))):
            raise ValueError("Turn positions must be contiguous from zero")
        if any(turn.section >= len(self.outline) for turn in self.turns):
            raise ValueError("Turn section does not exist")
        if {turn.speaker for turn in self.turns} != {"HOST", "GUEST"}:
            raise ValueError("Dialogue must contain both speakers")
        return self


class RevisionInput(StrictModel):
    parent_id: UUID | None = None
    expected_parent_hash: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    dialogue: Dialogue


class ApproveInput(StrictModel):
    expected_hash: str = Field(pattern=r"^[a-f0-9]{64}$")


class RenderInput(StrictModel):
    revision_id: UUID
    host_voice_id: str = Field(min_length=1, max_length=100)
    guest_voice_id: str = Field(min_length=1, max_length=100)
    pause_ms: int = Field(default=250, ge=0, le=2000)
    idempotency_key: str = Field(min_length=8, max_length=100)


class SpeechReviewInput(StrictModel):
    acknowledged: Literal[True]
    intended_use: Literal["personal"]
    expected_digest: str = Field(pattern=r"^[a-fA-F0-9]{64}$")


class VoicePreviewInput(StrictModel):
    voice_id: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=3, max_length=160)


class OutlineInput(StrictModel):
    idempotency_key: str = Field(min_length=8, max_length=100)


class RefineInput(StrictModel):
    section: int = Field(ge=0, le=50)
    instruction: str = Field(min_length=3, max_length=500)
    expected_hash: str = Field(pattern=r"^[a-f0-9]{64}$")
    idempotency_key: str = Field(min_length=8, max_length=100)


class ErrorBody(StrictModel):
    code: str
    message: str
    retryable: bool = False
    request_id: str
