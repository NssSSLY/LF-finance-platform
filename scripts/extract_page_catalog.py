"""Keep the page catalogue and review definitions generated from the same source."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name("extract_page_specifications.py")), run_name="__main__")
