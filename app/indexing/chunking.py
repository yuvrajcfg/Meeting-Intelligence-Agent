from langchain_text_splitters import RecursiveCharacterTextSplitter


def chunk_transcript(transcript: str) -> list[str]:
    splitter = RecursiveCharacterTextSplitter.from_tiktoken_encoder(
        encoding_name="cl100k_base",
        chunk_size=500,
        chunk_overlap=75,
    )
    return splitter.split_text(transcript)
