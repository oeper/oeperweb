// For hosts on Linux older than 5.8 (older Android phones): faccessat() with AT_SYMLINK_NOFOLLOW needs the faccessat2
// system call, which they don't have. musl then answers "invalid", GLib concludes that no file exists, and XFCE's menu
// and dock stay empty. This checks the link itself with fstatat instead. The agent preloads the built file into desktops.
//   gcc -shared -fPIC -O2 -o faccessat-fix.so faccessat-fix.c
#define _GNU_SOURCE
#include <fcntl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

int faccessat(int fd, const char *path, int mode, int flags) {
  if (flags & AT_SYMLINK_NOFOLLOW) {
    struct stat st;
    if (fstatat(fd, path, &st, AT_SYMLINK_NOFOLLOW)) return -1;
    if (S_ISLNK(st.st_mode)) return 0;
  }
  return syscall(SYS_faccessat, fd, path, mode);
}
