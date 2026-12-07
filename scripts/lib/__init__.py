# AutoX shared Python automation utilities

# macOS: must run before anything imports pyautogui / pynput (AppKit / Quartz),
# otherwise a bouncing Python rocket icon appears in the Dock.
from lib import macos_background

macos_background.hide_dock_icon()
