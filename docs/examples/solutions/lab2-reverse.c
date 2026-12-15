#include <stdio.h>

int main(void) {
    long n, rev = 0;
    scanf("%ld", &n);
    while (n > 0) {
        rev = rev * 10 + n % 10;
        n = n / 10;
    }
    printf("%ld\n", rev);
    return 0;
}
