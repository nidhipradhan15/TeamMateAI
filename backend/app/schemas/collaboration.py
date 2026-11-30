from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    type: str
    title: str
    message: str
    link: Optional[str] = None
    is_read: bool
    created_at: datetime


class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: Optional[str] = None
    team_id: Optional[str] = None
    actor_id: str
    actor_name: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    description: str
    created_at: datetime


class TeamMessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)
    recipient_id: Optional[str] = None
    message_type: str = Field("text", pattern="^(text|call_event)$")


class TeamMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    team_id: str
    sender_id: str
    sender_name: str
    sender_avatar: Optional[str] = None
    recipient_id: Optional[str] = None
    message_type: str
    content: str
    created_at: datetime
