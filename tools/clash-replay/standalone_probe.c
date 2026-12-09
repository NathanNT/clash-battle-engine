#include <dlfcn.h>
#include <fcntl.h>
#include <link.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

enum { ENTRY_BYTES = 8 };

struct Entry {
    uintptr_t address;
    off_t file_offset;
};

static int locate_entry(struct dl_phdr_info *image, size_t size, void *argument) {
    (void)size;
    struct Entry *entry = argument;
    for (ElfW(Half) index = 0; index < image->dlpi_phnum; index++) {
        const ElfW(Phdr) *segment = &image->dlpi_phdr[index];
        if (segment->p_type != PT_LOAD || (segment->p_flags & (PF_R | PF_X)) != (PF_R | PF_X)) {
            continue;
        }
        uintptr_t start = image->dlpi_addr + segment->p_vaddr;
        if (segment->p_filesz >= ENTRY_BYTES && entry->address >= start
            && entry->address - start <= segment->p_filesz - ENTRY_BYTES) {
            entry->file_offset = segment->p_offset + (entry->address - start);
            return 1;
        }
    }
    return 0;
}

static int inspect_entry(void *library, const char *name) {
    dlerror();
    void *address = dlsym(library, name);
    const char *lookup_error = dlerror();
    if (lookup_error) {
        fprintf(stderr, "%s lookup failed: %s\n", name, lookup_error);
        return EXIT_FAILURE;
    }

    Dl_info owner;
    struct Entry entry = {.address = (uintptr_t)address};
    if (!address || dladdr(address, &owner) == 0 || !dl_iterate_phdr(locate_entry, &entry)) {
        fprintf(stderr, "Unable to identify the file-backed entry for %s.\n", name);
        return EXIT_FAILURE;
    }

    unsigned char file_bytes[ENTRY_BYTES];
    int file = open(owner.dli_fname, O_RDONLY | O_CLOEXEC);
    if (file < 0) {
        perror(owner.dli_fname);
        return EXIT_FAILURE;
    }
    ssize_t count = pread(file, file_bytes, sizeof(file_bytes), entry.file_offset);
    close(file);
    if (count != sizeof(file_bytes)) {
        fprintf(stderr, "Could not read the file bytes for %s.\n", name);
        return EXIT_FAILURE;
    }
    printf("%s owner: %s\n", name, owner.dli_fname);
    printf("%s first %d bytes: %s\n", name, ENTRY_BYTES,
           memcmp(file_bytes, address, sizeof(file_bytes)) == 0 ? "equal to file" : "different from file");
    return EXIT_SUCCESS;
}

int main(int argc, char **argv) {
    if (argc != 2 || argv[1][0] != '/') {
        fprintf(stderr, "Usage: %s /absolute/path/to/libg.so\n", argv[0]);
        return EXIT_FAILURE;
    }

    void *library = dlopen(argv[1], RTLD_NOW | RTLD_LOCAL);
    if (!library) {
        fprintf(stderr, "dlopen failed: %s\n", dlerror());
        return EXIT_FAILURE;
    }
    printf("loaded: %s\n", argv[1]);

    int status = inspect_entry(library, "JNI_OnLoad");
    if (status == EXIT_SUCCESS) {
        status = inspect_entry(library, "Java_com_supercell_titan_GameApp_createGameMain");
    }
    return dlclose(library) == 0 ? status : EXIT_FAILURE;
}
