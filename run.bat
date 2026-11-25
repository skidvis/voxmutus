@echo off
rem VoxMutus server for Windows: installs on first run, then starts.
rem NVIDIA build of PyTorch to use; override with: set TORCH_INDEX=https://download.pytorch.org/whl/cu130
if not defined TORCH_INDEX set TORCH_INDEX=https://download.pytorch.org/whl/cu126
set CMAKE_POLICY_VERSION_MINIMUM=3.5
cd /d "%~dp0server"
if exist .venv\installed goto run
python -m venv .venv || goto fail
where nvidia-smi >nul 2>nul && (.venv\Scripts\python -m pip install torch --index-url %TORCH_INDEX% || goto fail)
.venv\Scripts\python -m pip install -r requirements.txt || goto fail
type nul > .venv\installed
:run
.venv\Scripts\python server.py
pause
exit /b
:fail
echo Setup failed, see the errors above.
pause
exit /b 1
