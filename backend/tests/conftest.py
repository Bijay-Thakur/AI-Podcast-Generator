import os
import tempfile

os.environ["VOXGEN_DATA_DIR"] = tempfile.mkdtemp(prefix="voxgen-test-import-")
