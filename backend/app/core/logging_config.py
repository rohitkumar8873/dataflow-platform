import logging


def setup_logging(level: str = "INFO") -> None:
    """Configure one log format for the whole application."""
    logging.basicConfig(
        level=level.upper(),
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    )
    # The Databricks libraries are very chatty at INFO level
    logging.getLogger("databricks").setLevel(logging.WARNING)
    logging.getLogger("urllib3").setLevel(logging.WARNING)