export const productQuestions = {
  delivery: "რა ეღირება ამ პროდუქტის ჩემამდე მიტანა და როდის შევძლებ მის მიღებას?",
  assembly: "რა შედის კომპლექტში? ტექნიკას აწყობილს მივიღებ? თუ აწყობა ცალკე მომსახურებაა, რა ღირს?",
  warranty: "რა ვადით და რა პირობებით მოქმედებს გარანტია? სად შემიძლია ამ მოდელის სერვისით სარგებლობა?",
  installment: "შესაძლებელია ამ პროდუქტის განვადებით შეძენა? რა პირობებია?",
};

export function productQuestion(topic: unknown) {
  return typeof topic === "string" && Object.hasOwn(productQuestions, topic)
    ? productQuestions[topic as keyof typeof productQuestions] : "";
}
