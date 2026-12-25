export interface PublicChatUser {
  id: string;
  name: string;
}

export interface ChatReplySummary {
  id: string;
  name: string;
  text: string;
}

export interface ChatMessageDto {
  id: string;
  matchId: string;
  chatSeq: number;
  user: PublicChatUser;
  text: string;
  replyTo: ChatReplySummary | null;
  createdAt: string;
}

export interface SendChatMessageRequest {
  text: string;
  replyToId?: string;
  clientMessageId?: string;
}

export interface SendChatMessageResponse {
  message: ChatMessageDto;
}

export interface ChatHistoryResponse {
  messages: ChatMessageDto[];
  hasMore: boolean;
  latestChatSeq: number;
}
